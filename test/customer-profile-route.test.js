import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { onRequest } from '../src/middleware.js';
import { customerOrdersPath } from '../src/lib/customer-routes.js';

test('customer profile shows saved photo URLs and keeps editing behind an explicit button', async () => {
  const page = await readFile(new URL('../src/pages/customer/profile.astro', import.meta.url), 'utf8');
  const component = await readFile(new URL('../src/components/customer/CustomerProfile.vue', import.meta.url), 'utf8');
  assert.match(component, /id="profile-edit-button"/);
  assert.match(component, /id="profile-form"/);
  assert.match(component, /:hidden="!formVisible"/);
  assert.match(component, /\/api\/customer\/profile\/photo\?index=/);
  assert.match(component, /target="_blank"/);
  assert.match(component, /Buka foto customer/);
  assert.match(page, /profileVerified=\{profile\?\.verified === true\}/);
  assert.doesNotMatch(page, /Perubahan data akan meminta verifikasi ulang/);
  assert.doesNotMatch(page, /Profil sudah terverifikasi\. Foto customer dapat diperbarui; KTP terkunci/);
  const shell = await readFile(new URL('../src/layouts/CustomerShell.astro', import.meta.url), 'utf8');
  assert.match(shell, /profileVerified &&/);
  assert.match(shell, /\.verified-check[\s\S]*?color: #2563eb/);
});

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

test('talent application redirects unauthenticated visitors to the registration OTP flow', async () => {
  const url = new URL('https://temenin.invalid/daftar-talent');
  const response = await onRequest({
    url,
    cookies: { get: () => undefined },
    locals: {},
    redirect: (path) => Response.redirect(new URL(path, url)),
  }, () => new Response('application'));

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://temenin.invalid/login?next=talent-apply');
});

test('customer OTP login returns verified talent applicants to their application', async () => {
  const previousPostgrestUrl = process.env.POSTGREST_URL;
  const previousJwtSecret = process.env.POSTGREST_JWT_SECRET;
  const originalFetch = globalThis.fetch;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  globalThis.fetch = async () => new Response(JSON.stringify({ id: 'customer-id', email: 'talent@example.invalid', name: 'Talent' }));
  const url = new URL('https://temenin.invalid/login?next=talent-apply');
  try {
    const response = await onRequest({
      url,
      cookies: { get: (name) => name === 'temenin_customer_session' ? { value: 'a'.repeat(43) } : undefined },
      locals: {},
      redirect: (path) => Response.redirect(new URL(path, url)),
    }, () => new Response('login'));
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), 'https://temenin.invalid/daftar-talent');
  } finally {
    globalThis.fetch = originalFetch;
    if (previousPostgrestUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousPostgrestUrl;
    if (previousJwtSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousJwtSecret;
  }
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

test('customer order page receives a closed eligibility state from middleware', async () => {
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  const originalFetch = globalThis.fetch;
  process.env.POSTGREST_URL = 'http://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  globalThis.fetch = async (input) => {
    const path = new URL(input).pathname;
    if (path === '/rpc/lookup_session') {
      return new Response(JSON.stringify({ id: 'customer-id', name: 'Customer', email: 'customer@example.invalid' }));
    }
    if (path === '/own_customer_profile') {
      return new Response(JSON.stringify([{ profile_complete: false, verified: false }]));
    }
    throw new Error('unexpected PostgREST request');
  };
  const url = new URL('https://temenin.invalid/customer/orders');
  const context = {
    url,
    cookies: { get: (name) => name === 'temenin_customer_session' ? { value: 'a'.repeat(43) } : undefined },
    locals: {},
    redirect: (path) => Response.redirect(new URL(path, url)),
  };
  let continued = false;
  try {
    const response = await onRequest(context, async () => {
      continued = true;
      return new Response('orders');
    });
    assert.equal(response.status, 200);
    assert.equal(continued, true);
    assert.deepEqual(context.locals.customerOrderEligibility, { profileComplete: false, verified: false });
  } finally {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
  }
});
