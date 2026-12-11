import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { discardPartnerImage, MAX_PARTNER_IMAGE_BYTES, PartnerImageError, readPartnerImage, readPartnerSubmission, savePartnerImage, savePartnerImages, validatePartnerImage } from '../src/lib/partner-image.js';

test('partner image upload accepts supported file signatures', async () => {
  const jpeg = new File([Uint8Array.from([0xff, 0xd8, 0xff, 0x00])], 'photo.jpg', { type: 'image/jpeg' });
  const webp = new File([Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])], 'photo.webp', { type: 'image/webp' });

  assert.equal((await validatePartnerImage(jpeg)).extension, 'jpg');
  assert.equal((await validatePartnerImage(webp)).extension, 'webp');
});

test('partner image upload rejects mismatched or oversized files', async () => {
  const invalid = new File([Uint8Array.from([0, 1, 2])], 'photo.jpg', { type: 'image/jpeg' });
  const oversized = new File([new Uint8Array(MAX_PARTNER_IMAGE_BYTES + 1)], 'photo.jpg', { type: 'image/jpeg' });

  await assert.rejects(validatePartnerImage(invalid), PartnerImageError);
  await assert.rejects(validatePartnerImage(oversized), (error) => error instanceof PartnerImageError && error.code === 'image_too_large' && error.status === 413);
});

function oversizedMultipart(overrides = {}) {
  return new Request('https://temenin.invalid/api/admin/partners', {
    method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=temenin' },
    ...overrides,
  });
}

test('partner upload rejects a declared body larger than the allowance before parsing', async () => {
  const request = oversizedMultipart({ headers: { 'content-type': 'multipart/form-data; boundary=temenin', 'content-length': String(MAX_PARTNER_IMAGE_BYTES * 9 + 256 * 1024 + 1) } });
  await assert.rejects(readPartnerSubmission(request), (error) => error instanceof PartnerImageError && error.code === 'image_too_large' && error.status === 413);
});

test('partner upload stops reading a streamed body that exceeds the allowance', async () => {
  const chunk = new Uint8Array(1024 * 1024);
  let sent = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (sent === 46) return controller.close();
      sent += 1;
      controller.enqueue(chunk);
    },
  });
  await assert.rejects(readPartnerSubmission(oversizedMultipart({ body, duplex: 'half' })), (error) => error instanceof PartnerImageError && error.code === 'image_too_large' && error.status === 413);
});

test('partner submissions accept multiple gallery image files', async () => {
  const form = new FormData();
  form.set('data', JSON.stringify({ name: 'Talent' }));
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
  form.append('gallery_images', new File([jpeg], 'foto-1.jpg', { type: 'image/jpeg' }));
  form.append('gallery_images', new File([jpeg], 'foto-2.jpg', { type: 'image/jpeg' }));

  const submission = await readPartnerSubmission(new Request('https://temenin.invalid/api/admin/partners', {
    method: 'POST',
    body: form,
  }));
  assert.equal(submission.image, null);
  assert.equal(submission.galleryImages.length, 2);
});

test('partner image upload saves and serves files from the configured directory', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-upload-'));
  const previousDirectory = process.env.UPLOAD_DIR;
  const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
  process.env.UPLOAD_DIR = directory;
  try {
    const upload = await savePartnerImage(new File([bytes], 'photo.jpg', { type: 'image/jpeg' }));
    const filename = upload.url.split('/').at(-1);
    assert.match(upload.url, /^\/images\/partners\/uploads\/[a-f0-9]{48}\.jpg$/);
    assert.deepEqual(await readPartnerImage(filename), Buffer.from(bytes));
    await discardPartnerImage(upload);
    assert.equal(await readPartnerImage(filename), null);
  } finally {
    if (previousDirectory === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousDirectory;
    await rm(directory, { recursive: true, force: true });
  }
});

test('partner image batch removes earlier uploads if a later image is invalid', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-upload-'));
  const previousDirectory = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = directory;
  try {
    const jpeg = new File([Uint8Array.from([0xff, 0xd8, 0xff, 0x00])], 'photo.jpg', { type: 'image/jpeg' });
    const invalid = new File([Uint8Array.from([0, 1, 2])], 'bad.jpg', { type: 'image/jpeg' });
    await assert.rejects(savePartnerImages([jpeg, invalid]), PartnerImageError);
    assert.deepEqual(await readdir(directory), []);
  } finally {
    if (previousDirectory === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousDirectory;
    await rm(directory, { recursive: true, force: true });
  }
});
