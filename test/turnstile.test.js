import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyTurnstile } from '../src/lib/turnstile.js';

test('Turnstile requires a token and a configured secret before calling Cloudflare', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ success: true }); };
  try {
    const request = new Request('https://temenin.invalid/login');
    assert.deepEqual(await verifyTurnstile(request, 'admin_login', { TURNSTILE_SECRET_KEY: 'secret' }), {
      valid: false,
      unavailable: false,
    });
    assert.deepEqual(await verifyTurnstile(request, 'admin_login', {}), {
      valid: false,
      unavailable: true,
    });
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Turnstile accepts only successful tokens bound to the expected action', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), body: new URLSearchParams(options.body) });
    return Response.json({ success: true, action: 'customer_register', hostname: 'temenin.invalid' });
  };
  try {
    const request = new Request('https://temenin.invalid/login', {
      headers: { origin: 'https://temenin.invalid', 'x-turnstile-token': 'opaque-token' },
    });
    assert.deepEqual(await verifyTurnstile(request, 'customer_register', { TURNSTILE_SECRET_KEY: 'private-secret' }), {
      valid: true,
      unavailable: false,
    });
    assert.deepEqual(await verifyTurnstile(request, 'admin_login', { TURNSTILE_SECRET_KEY: 'private-secret' }), {
      valid: false,
      unavailable: false,
    });
    const wrongHostnameRequest = new Request('https://temenin.invalid/login', {
      headers: { origin: 'https://attacker.invalid', 'x-turnstile-token': 'opaque-token' },
    });
    assert.deepEqual(await verifyTurnstile(wrongHostnameRequest, 'customer_register', { TURNSTILE_SECRET_KEY: 'private-secret' }), {
      valid: false,
      unavailable: false,
    });
    assert.equal(calls.length, 3);
    assert.equal(calls[0].url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(calls[0].body.get('secret'), 'private-secret');
    assert.equal(calls[0].body.get('response'), 'opaque-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
