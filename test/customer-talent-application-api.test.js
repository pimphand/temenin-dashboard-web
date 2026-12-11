import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { POST } from '../src/pages/api/customer/talent-applications.js';

async function submitContext() {
  const jpeg = await readFile(new URL('../public/images/partners/partner-01.jpg', import.meta.url));
  const form = new FormData();
  form.set('full_name', 'Aulia');
  form.set('phone', '081234567890');
  form.set('age', '25');
  form.set('height_cm', '170');
  form.set('weight_kg', '60');
  form.set('hobbies', 'Membaca');
  form.set('ktp', new File([jpeg], 'ktp.jpg', { type: 'image/jpeg' }));
  for (let index = 1; index <= 3; index++) {
    form.append('photos', new File([jpeg], `foto-${index}.jpg`, { type: 'image/jpeg' }));
  }
  return {
    locals: { customer: { id: 'customer-id' } },
    request: new Request('https://temenin.invalid/api/customer/talent-applications', {
      method: 'POST',
      headers: { origin: 'https://temenin.invalid' },
      body: form,
    }),
  };
}

async function withUploadEnvironment(run) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-talent-api-'));
  const previousDirectory = process.env.UPLOAD_DIR;
  const previousKey = process.env.TALENT_DOCUMENT_KEY;
  const previousPostgrestUrl = process.env.POSTGREST_URL;
  const previousJwtSecret = process.env.POSTGREST_JWT_SECRET;
  const originalFetch = globalThis.fetch;
  process.env.UPLOAD_DIR = directory;
  process.env.TALENT_DOCUMENT_KEY = 'dummy-test-document-key-with-more-than-32-bytes';
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  try {
    await run(directory);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, previous] of [
      ['UPLOAD_DIR', previousDirectory],
      ['TALENT_DOCUMENT_KEY', previousKey],
      ['POSTGREST_URL', previousPostgrestUrl],
      ['POSTGREST_JWT_SECRET', previousJwtSecret],
    ]) {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
    await rm(directory, { recursive: true, force: true });
  }
}

test('uncertain application RPC keeps uploaded files when the row was committed', async () => {
  await withUploadEnvironment(async (directory) => {
    globalThis.fetch = async (url) => new URL(url).pathname.endsWith('/own_talent_applications')
      ? new Response(JSON.stringify([{ id: 'saved-application', status: 'pending' }]))
      : new Response(JSON.stringify({ code: 'XX000', message: 'connection interrupted' }), { status: 500 });
    const response = await POST(await submitContext());
    assert.equal(response.status, 201);
    const applicationDirectories = await readdir(path.join(directory, 'talent-applications'));
    assert.equal(applicationDirectories.length, 1);
    const applicationDirectory = path.join(directory, 'talent-applications', applicationDirectories[0]);
    assert.equal((await readdir(path.join(applicationDirectory, 'ktp'))).length, 1);
    assert.equal((await readdir(path.join(applicationDirectory, 'photos'))).length, 3);
  });
});

test('uncertain application RPC removes files when the row was not committed', async () => {
  await withUploadEnvironment(async (directory) => {
    globalThis.fetch = async (url) => new URL(url).pathname.endsWith('/own_talent_applications')
      ? new Response('[]')
      : new Response(JSON.stringify({ code: 'XX000', message: 'connection interrupted' }), { status: 500 });
    const response = await POST(await submitContext());
    assert.equal(response.status, 503);
    assert.deepEqual(await readdir(path.join(directory, 'talent-applications')), []);
  });
});
