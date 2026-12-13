import test from 'node:test';
import assert from 'node:assert/strict';
import { POST as requestOrderStart } from '../src/pages/api/customer/orders/[id]/start.js';
import { POST as respondOrderStart } from '../src/pages/api/customer/orders/[id]/start-response.js';

const orderId = '123e4567-e89b-12d3-a456-426614174000';

function context({ customer = null, id = orderId, origin = 'https://temenin.invalid', confirmed } = {}) {
  return {
    locals: { customer },
    params: { id },
    request: new Request('https://temenin.invalid/api/customer/orders/' + id, {
      method: 'POST',
      headers: {
        origin,
        ...(confirmed === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(confirmed === undefined ? {} : { body: JSON.stringify({ confirmed }) }),
    }),
  };
}

test('starting an order requires a customer session and valid same-origin order id', async () => {
  assert.equal((await requestOrderStart(context())).status, 401);
  assert.equal((await requestOrderStart(context({ customer: { id: 'customer-id' }, origin: 'https://attacker.invalid' }))).status, 403);
  assert.equal((await requestOrderStart(context({ customer: { id: 'customer-id' }, id: 'bad-id' }))).status, 400);
  assert.equal((await respondOrderStart(context({ customer: { id: 'customer-id' } }))).status, 400);
});

test('talent start requests and customer responses use their scoped PostgREST RPCs', async () => {
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const target = new URL(url);
    const body = JSON.parse(options.body);
    calls.push({ target, body });
    const start = target.pathname.endsWith('/request_order_start');
    const confirmed = body.p_confirmed === true;
    return new Response(JSON.stringify([start
      ? { id: orderId, status: 'dikonfirmasi_admin', start_requested_at: '2026-12-13T03:00:00Z', customer_id: '223e4567-e89b-12d3-a456-426614174000', partner_id: 7 }
      : {
        id: orderId,
        status: confirmed ? 'berjalan' : 'dikonfirmasi_admin',
        start_requested_at: confirmed ? '2026-12-13T03:00:00Z' : null,
        started_at: confirmed ? '2026-12-13T03:02:00Z' : null,
        customer_id: '223e4567-e89b-12d3-a456-426614174000',
        partner_id: 7,
      }]), {
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const start = await requestOrderStart(context({ customer: { id: 'talent-customer-id' } }));
    assert.equal(start.status, 200);
    assert.equal(calls[0].target.pathname, '/rpc/request_order_start');
    assert.deepEqual(calls[0].body, { p_order_id: orderId });

    const response = await respondOrderStart(context({ customer: { id: 'customer-id' }, confirmed: true }));
    assert.equal(response.status, 200);
    assert.equal(calls[1].target.pathname, '/rpc/respond_order_start');
    assert.deepEqual(calls[1].body, { p_order_id: orderId, p_confirmed: true });
    assert.equal((await response.json()).order.started_at, '2026-12-13T03:02:00Z');

    const decline = await respondOrderStart(context({ customer: { id: 'customer-id' }, confirmed: false }));
    assert.equal(decline.status, 200);
    assert.deepEqual(calls[2].body, { p_order_id: orderId, p_confirmed: false });
    assert.equal((await decline.json()).order.start_requested_at, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
