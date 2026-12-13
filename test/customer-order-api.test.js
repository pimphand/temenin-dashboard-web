import test from 'node:test';
import assert from 'node:assert/strict';
import { POST as cancelOrder } from '../src/pages/api/customer/orders/[id]/cancel.js';
import { GET as getCustomerOrders, POST as createOrder } from '../src/pages/api/customer/orders/index.js';
import { PATCH as updateTalentProfile } from '../src/pages/api/customer/talent-profile.js';
import { POST as createPartner } from '../src/pages/api/admin/partners/index.js';

function requestContext({ customer = null, admin = null, origin = 'https://temenin.invalid', id = 'not-a-uuid' } = {}) {
  return {
    locals: { customer, admin },
    params: { id },
    request: new Request(`https://temenin.invalid/api/customer/orders/${id}/cancel`, {
      method: 'POST',
      headers: { origin },
    }),
  };
}

test('customer order lookup returns HTTP 200 with an empty array when there are no orders', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(new URL(input).pathname, '/customer_orders');
    return new Response('[]', { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const response = await getCustomerOrders({
      locals: { customer: { id: 'customer-id' } },
      request: new Request('https://temenin.invalid/api/customer/orders'),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { orders: [] });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('customer order cancellation rejects missing and wrong-role sessions before data access', async () => {
  assert.equal((await cancelOrder(requestContext())).status, 401);
  assert.equal((await cancelOrder(requestContext({ admin: { id: 'admin-id' } }))).status, 403);
});

test('customer order cancellation enforces same-origin and UUID input', async () => {
  const customer = { id: 'customer-id' };
  assert.equal((await cancelOrder(requestContext({ customer, origin: 'https://attacker.invalid' }))).status, 403);
  assert.equal((await cancelOrder(requestContext({ customer }))).status, 400);
});

test('customer cancellation only patches orders that are still waiting for admin', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  let target;
  let submitted;
  globalThis.fetch = async (url, options) => {
    target = new URL(url);
    submitted = JSON.parse(options.body);
    return new Response(JSON.stringify([{ id: '123e4567-e89b-12d3-a456-426614174000', status: 'dibatalkan_customer' }]), {
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const response = await cancelOrder(requestContext({
      customer: { id: 'customer-id' },
      id: '123e4567-e89b-12d3-a456-426614174000',
    }));
    assert.equal(response.status, 200);
    assert.equal(target.searchParams.get('status'), 'eq.menunggu_admin');
    assert.deepEqual(submitted, { status: 'dibatalkan_customer' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('customer order creation reports a pending order as a conflict', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => new URL(url).pathname.endsWith('/own_customer_profile')
    ? new Response(JSON.stringify([{ profile_complete: true, verified: true }]))
    : new Response(
      JSON.stringify({ code: 'PT409', message: 'order_pending' }),
      { status: 409, headers: { 'Content-Type': 'application/json' } },
    );
  try {
    const response = await createOrder({
      locals: { customer: { id: 'customer-id' } },
      request: new Request('https://temenin.invalid/api/customer/orders', {
        method: 'POST',
        headers: { origin: 'https://temenin.invalid', 'content-type': 'application/json' },
        body: JSON.stringify({
          partner_id: 1,
          service_request: 'Teman Makan',
          service_date: '2999-01-01',
          start_time: '10:00',
          duration_hours: 2,
          meeting_place: 'Kafe Senja',
          note: '',
        }),
      }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'order_pending' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('customer order creation reports talent schedule conflicts separately', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => new Response(
    JSON.stringify(calls++ === 0
      ? [{ profile_complete: true, verified: true }]
      : { code: 'PT409', message: 'schedule_conflict' }),
    { status: calls === 1 ? 200 : 409, headers: { 'Content-Type': 'application/json' } },
  );
  try {
    const response = await createOrder({
      locals: { customer: { id: 'customer-id' } },
      request: new Request('https://temenin.invalid/api/customer/orders', {
        method: 'POST',
        headers: { origin: 'https://temenin.invalid', 'content-type': 'application/json' },
        body: JSON.stringify({
          partner_id: 1,
          service_request: 'Teman Makan',
          service_date: '2999-01-01',
          start_time: '10:00',
          duration_hours: 2,
          meeting_place: 'Kafe Senja',
          note: '',
        }),
      }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'schedule_conflict' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('talent schedule setting is validated and updated only through the signed own-profile RPC', async () => {
  assert.equal((await updateTalentProfile(requestContext())).status, 401);
  const customer = { id: 'talent-customer-id' };
  for (const body of [{ schedule_gap_hours: 1 }, { schedule_gap_hours: 4, partner_id: 2 }]) {
    const invalid = await updateTalentProfile({
      locals: { customer },
      request: new Request('https://temenin.invalid/api/customer/talent-profile', {
        method: 'PATCH',
        headers: { origin: 'https://temenin.invalid', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    assert.equal(invalid.status, 400);
  }

  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  let target;
  let submitted;
  globalThis.fetch = async (url, options) => {
    target = new URL(url);
    submitted = JSON.parse(options.body);
    return new Response(JSON.stringify([{ schedule_gap_hours: 4 }]), {
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const response = await updateTalentProfile({
      locals: { customer },
      request: new Request('https://temenin.invalid/api/customer/talent-profile', {
        method: 'PATCH',
        headers: { origin: 'https://temenin.invalid', 'content-type': 'application/json' },
        body: JSON.stringify({ schedule_gap_hours: 4 }),
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(target.pathname, '/rpc/update_own_talent_schedule_gap');
    assert.deepEqual(submitted, { p_schedule_gap_hours: 4 });
    assert.deepEqual(await response.json(), { schedule_gap_hours: 4 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('customer order creation rejects linked talent accounts', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => new URL(url).pathname.endsWith('/own_customer_profile')
    ? new Response(JSON.stringify([{ profile_complete: true, verified: true }]))
    : new Response(
      JSON.stringify({ code: 'PT403', message: 'talent_cannot_order' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );
  try {
    const response = await createOrder({
      locals: { customer: { id: 'talent-customer-id' } },
      request: new Request('https://temenin.invalid/api/customer/orders', {
        method: 'POST',
        headers: { origin: 'https://temenin.invalid', 'content-type': 'application/json' },
        body: JSON.stringify({
          partner_id: 1,
          service_request: 'Teman Makan',
          service_date: '2999-01-01',
          start_time: '10:00',
          duration_hours: 2,
          meeting_place: 'Kafe Senja',
          note: '',
        }),
      }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'talent_cannot_order' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('customer order creation blocks unverified profiles before calling the order RPC', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    const pathname = new URL(url).pathname;
    calls.push(pathname);
    return new Response(JSON.stringify([{ profile_complete: true, verified: false }]));
  };
  try {
    const response = await createOrder({
      locals: { customer: { id: 'customer-id' } },
      request: new Request('https://temenin.invalid/api/customer/orders', {
        method: 'POST',
        headers: { origin: 'https://temenin.invalid', 'content-type': 'application/json' },
        body: JSON.stringify({
          partner_id: 1,
          service_request: 'Teman Makan',
          service_date: '2999-01-01',
          start_time: '10:00',
          duration_hours: 2,
          meeting_place: 'Kafe Senja',
          note: '',
        }),
      }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'customer_profile_unverified' });
    assert.deepEqual(calls, ['/own_customer_profile']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('shared partner creation requires an admin session and same-origin request', async () => {
  const createRequest = (locals, body = {}, origin = 'https://temenin.invalid') => ({
    locals,
    request: new Request('https://temenin.invalid/api/admin/partners', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  assert.equal((await createPartner(createRequest({ customer: null, admin: null }))).status, 401);
  assert.equal((await createPartner(createRequest({ customer: { id: 'customer-id' }, admin: null }))).status, 403);
  assert.equal((await createPartner(createRequest({ customer: null, admin: { id: 'admin-id' } }, {}, 'https://attacker.invalid'))).status, 403);
  assert.equal((await createPartner(createRequest({ customer: null, admin: { id: 'admin-id' } }))).status, 400);
});
