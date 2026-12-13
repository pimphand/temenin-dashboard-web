import test from 'node:test';
import assert from 'node:assert/strict';
import { GET, POST } from '../src/pages/api/customer/profile.js';

function context({ customer = null, origin = 'https://temenin.invalid', contentType = 'application/json', method = 'POST' } = {}) {
  return {
    locals: { customer, admin: null },
    request: new Request('https://temenin.invalid/api/customer/profile', {
      method,
      headers: { origin, 'content-type': contentType },
      ...(method === 'POST' ? { body: '{}' } : {}),
    }),
  };
}

test('customer profile status returns a successful empty state for an empty view', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(new URL(input).pathname, '/own_customer_profile');
    return new Response('[]', { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const response = await GET(context({ customer: { id: 'customer-id' }, method: 'GET' }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { profile: null });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('customer profile submission requires a customer session and same-origin request', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('must not call PostgREST'); };
  try {
    assert.equal((await POST(context())).status, 401);
    assert.equal((await POST(context({ customer: { id: 'customer-id' }, origin: 'https://attacker.invalid' }))).status, 403);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('customer profile submission rejects non-multipart or incomplete input', async () => {
  const response = await POST(context({ customer: { id: 'customer-id' } }));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid_input' });
});

test('an approved customer cannot replace their KTP through the profile API', async () => {
  const previous = {
    url: process.env.POSTGREST_URL,
    secret: process.env.POSTGREST_JWT_SECRET,
    key: process.env.TALENT_DOCUMENT_KEY,
  };
  const originalFetch = globalThis.fetch;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  process.env.TALENT_DOCUMENT_KEY = 'dummy-test-document-key-with-more-than-32-bytes';
  const customerId = '11111111-1111-4111-8111-111111111111';
  const form = new FormData();
  for (const [name, value] of Object.entries({
    name: 'Aulia',
    full_address: 'Jl. Melati 10',
    postal_code: '63117',
    province: 'Jawa Timur',
    city: 'Madiun',
    district: 'Kartoharjo',
    village: 'Klegen',
  })) form.set(name, value);
  form.set('ktp', new File([new Uint8Array([0xff, 0xd8, 0xff])], 'ktp.jpg', { type: 'image/jpeg' }));
  globalThis.fetch = async (input) => {
    assert.equal(new URL(input).pathname, '/own_customer_profile');
    return new Response(JSON.stringify([{ verified: true }]), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const request = new Request('https://temenin.invalid/api/customer/profile', {
      method: 'POST',
      headers: { origin: 'https://temenin.invalid' },
      body: form,
    });
    const response = await POST({ locals: { customer: { id: customerId }, admin: null }, request });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'ktp_locked' });
  } finally {
    globalThis.fetch = originalFetch;
    if (previous.url === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previous.url;
    if (previous.secret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previous.secret;
    if (previous.key === undefined) delete process.env.TALENT_DOCUMENT_KEY;
    else process.env.TALENT_DOCUMENT_KEY = previous.key;
  }
});
