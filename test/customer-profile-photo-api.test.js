import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { GET } from '../src/pages/api/customer/profile/photo.js';
import { saveCustomerProfileFiles } from '../src/lib/talent-application-files.js';

function context({ customer = null, index = '0' } = {}) {
  return {
    locals: { customer, admin: null },
    params: {},
    url: new URL(`https://temenin.invalid/api/customer/profile/photo?index=${index}`),
    request: new Request(`https://temenin.invalid/api/customer/profile/photo?index=${index}`),
  };
}

test('customer profile photo requires a customer session and valid index', async () => {
  assert.equal((await GET(context())).status, 401);
  assert.equal((await GET(context({ customer: { id: randomUUID() }, index: '3' }))).status, 404);
});

test('customer photo-key lookup exposes only the active authenticated customer’s own keys', async () => {
  const migration = await readFile(new URL('../db/migrations/0046_own_customer_profile_photo_keys.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE FUNCTION temenin_api\.own_customer_profile_photo_keys\(\) RETURNS SETOF uuid[\s\S]*?SECURITY DEFINER/);
  assert.match(migration, /JOIN temenin_api\.customers c ON c\.id = p\.customer_id AND c\.active[\s\S]*?WHERE p\.customer_id = temenin_private\.request_subject\(\)/);
  assert.match(migration, /REVOKE ALL ON FUNCTION temenin_api\.own_customer_profile_photo_keys\(\)[\s\S]*?temenin_admin/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION temenin_api\.own_customer_profile_photo_keys\(\) TO temenin_customer/);
});

test('customer can reload an encrypted saved profile photo from their own profile', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'temenin-customer-photo-'));
  const customerId = randomUUID();
  const previous = {
    uploadDir: process.env.UPLOAD_DIR,
    documentKey: process.env.TALENT_DOCUMENT_KEY,
    postgrestUrl: process.env.POSTGREST_URL,
    jwtSecret: process.env.POSTGREST_JWT_SECRET,
  };
  const originalFetch = globalThis.fetch;
  process.env.UPLOAD_DIR = directory;
  process.env.TALENT_DOCUMENT_KEY = 'dummy-test-document-key-with-more-than-32-bytes';
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';

  try {
    const original = await readFile(new URL('../public/images/partners/partner-01.jpg', import.meta.url));
    const photos = Array.from({ length: 3 }, (_, index) => new File([original], `photo-${index}.jpg`, { type: 'image/jpeg' }));
    const saved = await saveCustomerProfileFiles(customerId, null, photos);
    globalThis.fetch = async (input) => {
      assert.equal(new URL(input).pathname, '/rpc/own_customer_profile_photo_keys');
      return new Response(JSON.stringify(saved.photoStorageKeys), { headers: { 'Content-Type': 'application/json' } });
    };

    const response = await GET(context({ customer: { id: customerId } }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/webp');
    const image = Buffer.from(await response.arrayBuffer());
    assert.equal(image.toString('ascii', 0, 4), 'RIFF');
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
  } finally {
    globalThis.fetch = originalFetch;
    if (previous.uploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previous.uploadDir;
    if (previous.documentKey === undefined) delete process.env.TALENT_DOCUMENT_KEY;
    else process.env.TALENT_DOCUMENT_KEY = previous.documentKey;
    if (previous.postgrestUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previous.postgrestUrl;
    if (previous.jwtSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previous.jwtSecret;
    await rm(directory, { recursive: true, force: true });
  }
});
