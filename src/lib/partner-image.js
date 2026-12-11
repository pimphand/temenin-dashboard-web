import { randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readJson } from './http.js';

export const MAX_PARTNER_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PARTNER_UPLOAD_BYTES = MAX_PARTNER_IMAGE_BYTES * 9 + 256 * 1024;
const signatures = [
  { extension: 'jpg', mime: 'image/jpeg', matches: (data) => data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  { extension: 'webp', mime: 'image/webp', matches: (data) => data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP' },
];

export class PartnerImageError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export function uploadDirectory() {
  return path.resolve(process.env.UPLOAD_DIR || 'uploads');
}

// Buffer the multipart body only up to the upload allowance, so an oversized
// submission is rejected before it is materialised in process memory.
async function readBodyWithinLimit(request, limit) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > limit) throw new PartnerImageError('image_too_large', 413);
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        throw new PartnerImageError('image_too_large', 413);
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function readPartnerSubmission(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.startsWith('multipart/form-data')) {
    return { body: await readJson(request), image: null, galleryImages: [] };
  }
  let form;
  try {
    const body = await readBodyWithinLimit(request, MAX_PARTNER_UPLOAD_BYTES);
    form = await new Response(body, { headers: { 'content-type': contentType } }).formData();
  } catch (error) {
    if (error instanceof PartnerImageError) throw error;
    return null;
  }
  const dataFields = form.getAll('data');
  const imageFields = form.getAll('image');
  const galleryImages = form.getAll('gallery_images');
  if (dataFields.length !== 1 || imageFields.length > 1 || galleryImages.length > 8
    || [...form.keys()].some((field) => !['data', 'image', 'gallery_images'].includes(field))) return null;
  const data = dataFields[0];
  if (typeof data !== 'string'
    || imageFields.some((file) => !file || typeof file.arrayBuffer !== 'function')
    || galleryImages.some((file) => !file || typeof file.arrayBuffer !== 'function')) return null;
  try {
    const body = JSON.parse(data);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return { body, image: imageFields[0] ?? null, galleryImages };
  } catch {
    return null;
  }
}

export async function validatePartnerImage(file) {
  if (!file || typeof file.arrayBuffer !== 'function' || typeof file.size !== 'number') {
    throw new PartnerImageError('invalid_image');
  }
  if (file.size > MAX_PARTNER_IMAGE_BYTES) throw new PartnerImageError('image_too_large', 413);

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.length) throw new PartnerImageError('invalid_image');
  if (bytes.length > MAX_PARTNER_IMAGE_BYTES) throw new PartnerImageError('image_too_large', 413);
  const signature = signatures.find((item) => item.matches(bytes));
  if (!signature || (file.type && file.type !== signature.mime)) throw new PartnerImageError('invalid_image');
  return { bytes, extension: signature.extension };
}

export async function savePartnerImage(file) {
  const { bytes, extension } = await validatePartnerImage(file);
  const filename = randomBytes(24).toString('hex') + '.' + extension;
  const directory = uploadDirectory();
  const filepath = path.join(directory, filename);
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(filepath, bytes, { flag: 'wx', mode: 0o640 });
  } catch (error) {
    if (error.code !== 'EEXIST') await unlink(filepath).catch(() => {});
    throw error;
  }
  return { url: '/images/partners/uploads/' + filename, filepath };
}

export async function savePartnerImages(files) {
  const uploads = [];
  try {
    for (const file of files) uploads.push(await savePartnerImage(file));
    return uploads;
  } catch (error) {
    await Promise.all(uploads.map((upload) => discardPartnerImage(upload).catch(() => {})));
    throw error;
  }
}

export async function discardPartnerImage(upload) {
  if (upload?.filepath) await unlink(upload.filepath).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

export async function readPartnerImage(filename) {
  if (!/^[a-f0-9]{48}\.(?:jpg|webp)$/.test(filename)) return null;
  try {
    return await readFile(path.join(uploadDirectory(), filename));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function partnerImageContentType(filename) {
  return filename.endsWith('.jpg') ? 'image/jpeg' : 'image/webp';
}
