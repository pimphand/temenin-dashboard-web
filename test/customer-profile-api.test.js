import test from 'node:test';
import assert from 'node:assert/strict';
import { PATCH } from '../src/pages/api/customer/me.js';

function profileContext({ customer = { id: 'customer-id' }, name = 'Nama Baru', origin = 'https://temenin.invalid' } = {}) {
  return {
    locals: { customer, admin: null },
    request: new Request('https://temenin.invalid/api/customer/me', {
      method: 'PATCH',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(name),
    }),
  };
}

test('customer profile update rejects wrong roles, foreign origins, and extra fields', async () => {
  assert.equal((await PATCH(profileContext({ customer: null }))).status, 401);
  assert.equal((await PATCH(profileContext({ origin: 'https://attacker.invalid' }))).status, 403);
  assert.equal((await PATCH(profileContext({ name: { name: 'Hana', email: 'other@example.invalid' } }))).status, 400);
});

test('customer profile update trims and writes only the account name for the session subject', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  let target;
  let submitted;
  globalThis.fetch = async (url, options) => {
    target = new URL(url);
    submitted = JSON.parse(options.body);
    return new Response(JSON.stringify([{ id: 'customer-id', email: 'old@example.invalid', name: 'Hana' }]), {
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const response = await PATCH(profileContext({ name: { name: '  Hana  ' } }));
    assert.equal(response.status, 200);
    assert.equal(target.pathname, '/customers');
    assert.equal(target.searchParams.get('id'), 'eq.customer-id');
    assert.deepEqual(submitted, { name: 'Hana' });
    assert.deepEqual(await response.json(), { user: { id: 'customer-id', email: 'old@example.invalid', name: 'Hana' } });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
