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
  form.set('date_of_birth', `${new Date().getUTCFullYear() - 25}-01-01`);
  form.set('full_address', 'Jl. Melati 10, RT 01/RW 02');
  form.set('postal_code', '63117');
  form.set('province', 'Jawa Timur');
  form.set('city', 'Madiun');
  form.set('district', 'Kartoharjo');
  form.set('village', 'Klegen');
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
      headers: { origin: 'https://temenin.invalid', 'x-turnstile-token': 'test-token' },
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
  const previousTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalFetch = globalThis.fetch;
  process.env.UPLOAD_DIR = directory;
  process.env.TALENT_DOCUMENT_KEY = 'dummy-test-document-key-with-more-than-32-bytes';
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  process.env.TURNSTILE_SECRET_KEY = 'test-turnstile-secret';
  try {
    await run(directory);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, previous] of [
      ['UPLOAD_DIR', previousDirectory],
      ['TALENT_DOCUMENT_KEY', previousKey],
      ['POSTGREST_URL', previousPostgrestUrl],
      ['POSTGREST_JWT_SECRET', previousJwtSecret],
      ['TURNSTILE_SECRET_KEY', previousTurnstileSecret],
    ]) {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
    await rm(directory, { recursive: true, force: true });
  }
}

test('talent applications reject a missing Turnstile token before parsing or saving uploads', async () => {
  await withUploadEnvironment(async (directory) => {
    let calls = 0;
    globalThis.fetch = async () => { calls++; throw new Error('unexpected request'); };
    const context = await submitContext();
    const headers = new Headers(context.request.headers);
    headers.delete('x-turnstile-token');
    context.request = new Request(context.request.url, {
      method: 'POST',
      headers,
      body: await context.request.clone().arrayBuffer(),
    });

    const response = await POST(context);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'turnstile_invalid' });
    assert.equal(calls, 0);
    assert.deepEqual(await readdir(directory), []);
  });
});

test('uncertain application RPC keeps uploaded files when the row was committed', async () => {
  await withUploadEnvironment(async (directory) => {
    let rpcBody;
    globalThis.fetch = async (url, options) => {
      if (new URL(url).pathname.endsWith('/siteverify')) {
        return Response.json({ success: true, action: 'talent_register', hostname: 'temenin.invalid' });
      }
      if (new URL(url).pathname.endsWith('/own_talent_applications')) {
        return new Response(JSON.stringify([{ id: 'saved-application', status: 'pending' }]));
      }
      rpcBody = JSON.parse(options.body);
      return new Response(JSON.stringify({ code: 'XX000', message: 'connection interrupted' }), { status: 500 });
    };
    const response = await POST(await submitContext());
    assert.equal(response.status, 201);
    assert.equal(rpcBody.p_full_address, 'Jl. Melati 10, RT 01/RW 02');
    assert.equal(rpcBody.p_postal_code, '63117');
    assert.equal(rpcBody.p_province, 'Jawa Timur');
    assert.equal(rpcBody.p_city, 'Madiun');
    assert.equal(rpcBody.p_district, 'Kartoharjo');
    assert.equal(rpcBody.p_village, 'Klegen');
    const applicationDirectories = await readdir(path.join(directory, 'talent-applications'));
    assert.equal(applicationDirectories.length, 1);
    const applicationDirectory = path.join(directory, 'talent-applications', applicationDirectories[0]);
    assert.equal((await readdir(path.join(applicationDirectory, 'ktp'))).length, 1);
    assert.equal((await readdir(path.join(applicationDirectory, 'photos'))).length, 3);
  });
});

test('uncertain application RPC removes files when the row was not committed', async () => {
  await withUploadEnvironment(async (directory) => {
    globalThis.fetch = async (url) => new URL(url).pathname.endsWith('/siteverify')
      ? Response.json({ success: true, action: 'talent_register', hostname: 'temenin.invalid' })
      : new URL(url).pathname.endsWith('/own_talent_applications')
        ? new Response('[]')
        : new Response(JSON.stringify({ code: 'XX000', message: 'connection interrupted' }), { status: 500 });
    const response = await POST(await submitContext());
    assert.equal(response.status, 503);
    assert.deepEqual(await readdir(path.join(directory, 'talent-applications')), []);
  });
});
