import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../src/middleware.js';
import { customerOrdersPath } from '../src/lib/customer-routes.js';

test('customer profile redirects unauthenticated visitors to customer login', async () => {
  const url = new URL('https://temenin.invalid/customer/profile');
  const response = await onRequest({
    url,
    cookies: { get: () => undefined },
    locals: {},
    redirect: (path) => Response.redirect(new URL(path, url)),
  }, () => new Response('profile'));

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://temenin.invalid/login?next=profile');
});

test('customer orders require login and preserve a valid partner selection', async () => {
  const url = new URL('https://temenin.invalid/customer/orders?partner=42');
  const response = await onRequest({
    url,
    cookies: { get: () => undefined },
    locals: {},
    redirect: (path) => Response.redirect(new URL(path, url)),
  }, () => new Response('orders'));

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://temenin.invalid/login?next=orders&partner=42');
});

test('customer orders discard malformed partner selections before login', async () => {
  const url = new URL('https://temenin.invalid/customer/orders?partner=42%23%2Fadmin&partner=43');
  const response = await onRequest({
    url,
    cookies: { get: () => undefined },
    locals: {},
    redirect: (path) => Response.redirect(new URL(path, url)),
  }, () => new Response('orders'));

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://temenin.invalid/login?next=orders');
});

test('customer login returns only to the orders page with a canonical partner id', () => {
  assert.equal(customerOrdersPath(new URLSearchParams('partner=42')), '/customer/orders?partner=42#orders');
  assert.equal(customerOrdersPath(new URLSearchParams('partner=42&partner=43')), '/customer/orders#orders');
  assert.equal(customerOrdersPath(new URLSearchParams('partner=2147483648')), '/customer/orders#orders');
});
