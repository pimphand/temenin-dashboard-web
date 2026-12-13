import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PATCH, DELETE } from '../src/pages/api/admin/customers/[id].js';
import { POST as restoreCustomer } from '../src/pages/api/admin/customers/[id]/restore.js';
import { POST as verifyCustomer } from '../src/pages/api/admin/customers/[id]/verify.js';

const id = '11111111-1111-4111-8111-111111111111';

function context(method, body, origin = 'https://temenin.invalid') {
  const url = `https://temenin.invalid/api/admin/customers/${id}`;
  return {
    locals: { admin: { id: 'admin-id' } },
    params: { id },
    request: new Request(url, { method, headers: { origin }, ...(body ? { body } : {}) }),
  };
}

function profileForm(postalCode = '63117') {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    name: 'Aulia',
    full_address: 'Jl. Melati 10, RT 01/RW 02',
    postal_code: postalCode,
    province: 'Jawa Timur',
    city: 'Madiun',
    district: 'Kartoharjo',
    village: 'Klegen',
  })) form.set(name, value);
  form.set('ktp', new File([], ''));
  return form;
}

test('admin customer updates use the restricted RPC and soft-delete/restore actions', async (t) => {
  const previousFetch = globalThis.fetch;
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const calls = [];
  globalThis.fetch = async (input, options) => {
    const pathname = new URL(input).pathname;
    calls.push({ pathname, body: options.body ? JSON.parse(options.body) : null });
    return new Response(pathname.endsWith('admin_update_customer')
      ? JSON.stringify({ old_ktp_storage_key: null, old_photo_storage_keys: [] })
      : 'true');
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
  });

  const invalid = await PATCH(context('PATCH', profileForm('6311')));
  assert.equal(invalid.status, 400);
  assert.equal(calls.length, 0);

  const updated = await PATCH(context('PATCH', profileForm()));
  assert.equal(updated.status, 200);
  assert.equal(calls[0].pathname, '/rpc/admin_update_customer');
  assert.equal(calls[0].body.p_customer_id, id);
  assert.equal(calls[0].body.p_replace_ktp, false);
  assert.equal(calls[0].body.p_replace_photos, false);

  const deleted = await DELETE(context('DELETE'));
  assert.equal(deleted.status, 200);
  assert.equal(calls[1].pathname, '/rpc/soft_delete_customer');
  assert.deepEqual(calls[1].body, { p_customer_id: id });

  const restored = await restoreCustomer(context('POST', null));
  assert.equal(restored.status, 200);
  assert.equal(calls[2].pathname, '/rpc/restore_customer');
});

test('customer profile migration keeps documents private and grants changes only to admins', async () => {
  const migration = await readFile(new URL('../db/migrations/0035_customer_profile_management.sql', import.meta.url), 'utf8');
  assert.match(migration, /ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(migration, /ADD COLUMN deleted_at timestamptz/);
  assert.match(migration, /CREATE TABLE temenin_private\.customer_profiles/);
  assert.match(migration, /REVOKE ALL ON temenin_private\.customer_profiles[\s\S]*?FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin/);
  assert.match(migration, /CREATE OR REPLACE VIEW temenin_api\.admin_customers[\s\S]*?c\.deleted_at[\s\S]*?has_ktp[\s\S]*?photo_count/);
  assert.doesNotMatch(migration, /AS ktp_storage_key|AS photo_storage_keys/);
  assert.match(migration, /CASE WHEN p_replace_ktp THEN p_ktp_storage_key ELSE previous_ktp END/);
  assert.match(migration, /CASE WHEN p_replace_photos THEN p_photo_storage_keys ELSE previous_photos END/);
  assert.match(migration, /UPDATE temenin_private\.sessions[\s\S]*?revoked_at = now()[\s\S]*?customer_id = p_customer_id/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION temenin_api\.admin_update_customer[\s\S]*?temenin_api\.soft_delete_customer[\s\S]*?temenin_api\.restore_customer[\s\S]*?TO temenin_admin/);
});

test('approved customer admin editor hides and disables KTP replacement while keeping photos editable', async () => {
  const page = await readFile(new URL('../src/pages/admin/customer.astro', import.meta.url), 'utf8');
  assert.match(page, /ktpInput\.disabled = customer\.verified === true/);
  assert.match(page, /customer-ktp-field/);
  assert.match(page, /customer-ktp-locked/);
  assert.match(page, /photosInput\.required = Number\(customer\.photo_count\) !== 3/);
});

test('admin customer API rejects KTP replacement when the database reports an approved profile', async (t) => {
  const previousFetch = globalThis.fetch;
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  globalThis.fetch = async () => new Response(JSON.stringify({
    code: 'PT403',
    message: 'customer_ktp_locked',
  }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
  });

  const response = await PATCH(context('PATCH', profileForm()));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'ktp_locked' });
});

test('admin verification records approval through the protected database RPC', async (t) => {
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  const originalFetch = globalThis.fetch;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  let target;
  let body;
  globalThis.fetch = async (url, options) => {
    target = new URL(url);
    body = JSON.parse(options.body);
    return new Response('true');
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
  });

  const response = await verifyCustomer({
    locals: { admin: { id: 'admin-id' } },
    params: { id },
    request: new Request(`https://temenin.invalid/api/admin/customers/${id}/verify`, {
      method: 'POST',
      headers: { origin: 'https://temenin.invalid' },
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(target.pathname, '/rpc/verify_customer_profile');
  assert.deepEqual(body, { p_customer_id: id });
});
