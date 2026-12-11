import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { requireSecret } from './security.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BYTES = 21 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_TYPES = [
  { mime: 'image/jpeg', extension: 'jpg', matches: (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { mime: 'image/png', extension: 'png', matches: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', extension: 'webp', matches: (bytes) => bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' },
];

export class TalentApplicationUploadError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function uploadDirectory() {
  return path.resolve(process.env.UPLOAD_DIR || 'uploads', 'talent-applications');
}

function applicationDirectory(applicationId) {
  if (!UUID.test(applicationId)) throw new TalentApplicationUploadError('invalid_input');
  return path.join(uploadDirectory(), applicationId.toLowerCase());
}

function documentKey() {
  return createHash('sha256').update(requireSecret('TALENT_DOCUMENT_KEY')).digest();
}

export function talentApplicationPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const full_name = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const compactPhone = rawPhone.replace(/[\s().-]/g, '');
  const phone = compactPhone.startsWith('+')
    ? compactPhone
    : compactPhone.startsWith('0')
      ? '+62' + compactPhone.slice(1)
      : compactPhone.startsWith('62')
        ? '+' + compactPhone
        : '+62' + compactPhone;
  const parseMeasurement = (value, min, max) => {
    if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
    const parsed = Number(value);
    return parsed >= min && parsed <= max ? parsed : null;
  };
  const height_cm = parseMeasurement(body.height_cm, 100, 250);
  const weight_kg = parseMeasurement(body.weight_kg, 25, 300);
  const age = parseMeasurement(body.age, 18, 120);
  const hobbies = typeof body.hobbies === 'string'
    ? [...new Set(body.hobbies.split(',').map((hobby) => hobby.trim()).filter(Boolean))]
    : null;
  if (!full_name || full_name.length > 120
    || !/^\+[1-9]\d{7,14}$/.test(phone)
    || height_cm === null || weight_kg === null || age === null
    || !hobbies?.length || hobbies.length > 12
    || hobbies.some((hobby) => hobby.length > 80)) return null;
  return { full_name, phone, height_cm, weight_kg, age, hobbies };
}

async function readRequestBody(request) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_REQUEST_BYTES) throw new TalentApplicationUploadError('upload_too_large', 413);
  if (!request.body) throw new TalentApplicationUploadError('invalid_input');
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        await reader.cancel().catch(() => {});
        throw new TalentApplicationUploadError('upload_too_large', 413);
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function readTalentApplicationSubmission(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.startsWith('multipart/form-data')) return null;
  let form;
  try {
    const body = await readRequestBody(request);
    form = await new Response(body, { headers: { 'content-type': contentType } }).formData();
  } catch (error) {
    if (error instanceof TalentApplicationUploadError) throw error;
    return null;
  }
  const photos = form.getAll('photos');
  const ktp = form.get('ktp');
  const requiredFields = ['full_name', 'phone', 'height_cm', 'weight_kg', 'age', 'hobbies', 'ktp'];
  if (requiredFields.some((field) => form.getAll(field).length !== 1)
    || [...form.keys()].some((field) => ![...requiredFields, 'photos'].includes(field))) {
    throw new TalentApplicationUploadError('invalid_input');
  }
  const body = {
    full_name: form.get('full_name'),
    phone: form.get('phone'),
    height_cm: form.get('height_cm'),
    weight_kg: form.get('weight_kg'),
    age: form.get('age'),
    hobbies: form.get('hobbies'),
  };
  if (photos.length < 1 || photos.length > 3 || !ktp || typeof ktp.arrayBuffer !== 'function'
    || photos.some((photo) => !photo || typeof photo.arrayBuffer !== 'function')) {
    throw new TalentApplicationUploadError('invalid_input');
  }
  return { body, ktp, photos };
}

async function imageBytes(file) {
  if (!file || typeof file.arrayBuffer !== 'function' || typeof file.size !== 'number'
    || file.size < 1 || file.size > MAX_FILE_BYTES) {
    throw new TalentApplicationUploadError(file?.size > MAX_FILE_BYTES ? 'upload_too_large' : 'invalid_image', file?.size > MAX_FILE_BYTES ? 413 : 400);
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = IMAGE_TYPES.find((type) => type.matches(bytes));
  if (!signature || (file.type && signature.mime !== file.type)) throw new TalentApplicationUploadError('invalid_image');
  let metadata;
  try {
    metadata = await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata();
  } catch {
    throw new TalentApplicationUploadError('invalid_image');
  }
  if (!metadata.width || !metadata.height || (metadata.pages ?? 1) > 1) throw new TalentApplicationUploadError('invalid_image');
  return { bytes, mime: signature.mime };
}

function encryptDocument(bytes) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', documentKey(), iv);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), encrypted]);
}

function decryptDocument(encrypted) {
  if (!encrypted || encrypted.length < 29 || encrypted[0] !== 1) return null;
  const key = documentKey();
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, encrypted.subarray(1, 13));
    decipher.setAuthTag(encrypted.subarray(13, 29));
    return Buffer.concat([decipher.update(encrypted.subarray(29)), decipher.final()]);
  } catch {
    return null;
  }
}

export async function saveTalentApplicationFiles(applicationId, ktp, photos) {
  const directory = applicationDirectory(applicationId);
  const ktpDirectory = path.join(directory, 'ktp');
  const photosDirectory = path.join(directory, 'photos');
  await mkdir(ktpDirectory, { recursive: true, mode: 0o700 });
  await mkdir(photosDirectory, { recursive: true, mode: 0o700 });
  const ktpStorageKey = randomUUID();
  const photoStorageKeys = [];
  try {
    const document = await imageBytes(ktp);
    await writeFile(path.join(ktpDirectory, ktpStorageKey + '.enc'), encryptDocument(document.bytes), { flag: 'wx', mode: 0o600 });
    for (const file of photos) {
      const { bytes } = await imageBytes(file);
      const photoStorageKey = randomUUID();
      const webp = await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      await writeFile(path.join(photosDirectory, photoStorageKey + '.webp.enc'), encryptDocument(webp), { flag: 'wx', mode: 0o600 });
      photoStorageKeys.push(photoStorageKey);
    }
    return { ktpStorageKey, ktpMime: document.mime, photoStorageKeys };
  } catch (error) {
    await rm(directory, { recursive: true, force: true }).catch(() => {});
    if (error instanceof TalentApplicationUploadError) throw error;
    throw new TalentApplicationUploadError('upload_unavailable', 503);
  }
}

async function readStoredFile(filePath, maxBytes) {
  let file;
  try {
    file = await open(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxBytes) return null;
    return await file.readFile();
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ELOOP') return null;
    throw error;
  } finally {
    await file?.close();
  }
}

export async function readTalentApplicationKtp(applicationId, storageKey) {
  if (!UUID.test(storageKey || '')) return null;
  const encrypted = await readStoredFile(path.join(applicationDirectory(applicationId), 'ktp', storageKey.toLowerCase() + '.enc'), MAX_FILE_BYTES + 64);
  return decryptDocument(encrypted);
}

export async function readTalentApplicationPhoto(applicationId, storageKey) {
  if (!UUID.test(storageKey || '')) return null;
  const encrypted = await readStoredFile(path.join(applicationDirectory(applicationId), 'photos', storageKey.toLowerCase() + '.webp.enc'), 20 * 1024 * 1024 + 64);
  return decryptDocument(encrypted);
}

export async function deleteTalentApplicationKtp(applicationId, storageKey) {
  if (!UUID.test(storageKey || '')) return;
  try {
    await unlink(path.join(applicationDirectory(applicationId), 'ktp', storageKey.toLowerCase() + '.enc'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export async function discardTalentApplicationFiles(applicationId) {
  await rm(applicationDirectory(applicationId), { recursive: true, force: true });
}
