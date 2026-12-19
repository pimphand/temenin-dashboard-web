import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import {
  generateOtp,
  hashAdminPassword,
  hashOtp,
  hashSessionToken,
  isProduction,
  newSessionToken,
  normalizeEmail,
  otpLimits,
  requireSecret,
  sessionTtl,
  verifyAdminPassword,
  signPostgrestJwt,
} from '../src/lib/security.js';
import { onRequest } from '../src/middleware.js';
import { sameOrigin } from '../src/lib/http.js';
import { POST as requestCustomerOtp } from '../src/pages/api/auth/customer/request.js';
import { otpDurationLabel } from '../src/lib/email.js';
import { customerOtpResendDelaySeconds } from '../src/lib/customer-auth-form.js';

test('email normalization validates and canonicalizes an address', () => {
  const mailbox = randomUUID();
  assert.equal(normalizeEmail(`  ${mailbox}@invalid.invalid `), `${mailbox}@invalid.invalid`);
  assert.equal(normalizeEmail('no-at-sign'), null);
});

test('OTP email expiry is readable in minutes without rounding remaining seconds', () => {
  assert.equal(otpDurationLabel(300), '5 menit');
  assert.equal(otpDurationLabel(90), '1 menit 30 detik');
  assert.equal(otpDurationLabel(45), '45 detik');
});

test('customer resend countdown follows the server backoff and stays capped', () => {
  assert.deepEqual([0, 1, 2, 3].map(customerOtpResendDelaySeconds), [60, 180, 300, 300]);
});

test('same-origin checks accept the served host and configured origin but reject foreign origins', () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousAppOrigin = process.env.APP_ORIGIN;
  const post = (url, origin) => new Request(url, { headers: { origin } });
  try {
    process.env.NODE_ENV = 'development';
    process.env.APP_ORIGIN = 'https://production.temenin.invalid';
    assert.equal(sameOrigin(post('http://localhost:4321/api', 'http://localhost:4321')), true);
    assert.equal(sameOrigin(post('http://localhost:4321/api', 'https://attacker.invalid')), false);

    process.env.NODE_ENV = 'production';
    // A placeholder or mismatched APP_ORIGIN must not block the origin the server actually serves.
    assert.equal(sameOrigin(post('http://localhost:4321/api', 'http://localhost:4321')), true);
    assert.equal(sameOrigin(post('https://production.temenin.invalid/api', 'https://production.temenin.invalid')), true);
    // TLS usually terminates at a proxy, so the served URL may be plain http.
    assert.equal(sameOrigin(post('http://app.temenin.invalid/api', 'https://app.temenin.invalid')), true);
    // A proxy that rewrites Host still works when APP_ORIGIN names the public origin.
    assert.equal(sameOrigin(post('http://localhost:4321/api', 'https://production.temenin.invalid')), true);
    assert.equal(sameOrigin(post('https://production.temenin.invalid/api', 'https://attacker.invalid')), false);
    assert.equal(sameOrigin(new Request('https://production.temenin.invalid/api')), false);
    assert.equal(sameOrigin(post('https://production.temenin.invalid/api', 'null')), false);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousAppOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousAppOrigin;
  }
});

test('OTP is six digits and its digest is bound to role, address, and secret', () => {
  const email = `${randomUUID()}@invalid.invalid`;
  const pepper = randomBytes(32).toString('hex');
  const code = generateOtp();
  assert.match(code, /^\d{6}$/);
  const digest = hashOtp('customer', email, code, pepper);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.notEqual(digest, hashOtp('admin', email, code, pepper));
  assert.notEqual(digest, hashOtp('customer', `${randomUUID()}@invalid.invalid`, code, pepper));
  assert.notEqual(digest, hashOtp('customer', email, code, randomBytes(32).toString('hex')));
});

test('fixed OTP mode requires an explicit non-production setting', () => {
  assert.equal(isProduction({}), true);
  assert.equal(isProduction({ IS_PRODUCTION: 'true' }), true);
  assert.equal(isProduction({ IS_PRODUCTION: 'false' }), false);
  assert.equal(isProduction({ IS_PRODUCTION: 'False' }), true);
  assert.equal(generateOtp({ IS_PRODUCTION: 'false' }), '123456');
  assert.match(generateOtp({}), /^\d{6}$/);
});

test('session token is opaque and only its digest is suitable for storage', () => {
  const token = newSessionToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(token, hashSessionToken(token));
  assert.equal(hashSessionToken(token), hashSessionToken(token));
});

test('PostgREST JWT carries the restricted role and optional subject', () => {
  const secret = randomBytes(32).toString('hex');
  const subject = randomUUID();
  const now = Date.now();
  const token = signPostgrestJwt('temenin_customer', subject, secret, now);
  const [header, payload, signature] = token.split('.');
  assert.equal(JSON.parse(Buffer.from(header, 'base64url')).alg, 'HS256');
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64url')), {
    role: 'temenin_customer', sub: subject, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 300,
  });
  assert.equal(signature, createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url'));
});

test('security configuration rejects weak or out-of-range values', () => {
  assert.throws(() => requireSecret('OTP_PEPPER', { OTP_PEPPER: 'short' }));
  assert.throws(() => otpLimits({ OTP_MAX_ATTEMPTS: '21' }));
  assert.equal(otpLimits({ OTP_MAX_PER_HOUR: '20' }).perHour, 5);
  assert.equal(otpLimits({ OTP_MAX_PER_HOUR: '2' }).perHour, 2);
  assert.equal(otpLimits({ OTP_RESEND_SECONDS: '1' }).resend, 60);
  assert.equal(otpLimits({}).perHour, 5);
  assert.throws(() => sessionTtl({ SESSION_TTL_SECONDS: '1' }));
});

test('customer and admin APIs reject requests without a session', async () => {
  for (const role of ['customer', 'admin']) {
    let continued = false;
    const context = {
      url: new URL(`https://temenin.invalid/api/${role}/me`),
      cookies: { get: () => undefined },
      locals: {},
      redirect: (location) => Response.redirect(new URL(location, 'https://temenin.invalid')),
    };
    const response = await onRequest(context, async () => { continued = true; return new Response('next'); });
    assert.equal(response.status, 401);
    assert.equal(continued, false);
  }
});

test('customer OTP request reports a sanitized configuration category without contacting services', async () => {
  const names = ['APP_ORIGIN', 'SMTP_URL', 'EMAIL_FROM', 'OTP_PEPPER', 'POSTGREST_URL', 'POSTGREST_JWT_SECRET'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  const originalError = console.error;
  const logs = [];

  Object.assign(process.env, {
    APP_ORIGIN: 'http://temenin.invalid',
    SMTP_URL: 'smtp://mail.temenin.invalid',
    EMAIL_FROM: 'Temenin <no-reply@temenin.invalid>',
  });
  delete process.env.OTP_PEPPER;
  delete process.env.POSTGREST_URL;
  delete process.env.POSTGREST_JWT_SECRET;
  console.error = (...values) => logs.push(values.join(' '));

  try {
    const request = new Request('http://temenin.invalid/api/auth/customer/request', {
      method: 'POST',
      headers: { origin: 'http://temenin.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'diagnostic-only@temenin.invalid' }),
    });
    const response = await requestCustomerOtp({ request });

    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'auth_unavailable' });
    assert.deepEqual(logs, ['[customer-auth] OTP request failed (config_otp_pepper)']);
  } finally {
    console.error = originalError;
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('non-production customer OTP is fixed and does not require or send email', async () => {
  const names = ['IS_PRODUCTION', 'APP_ORIGIN', 'SMTP_URL', 'EMAIL_FROM', 'OTP_PEPPER', 'POSTGREST_URL', 'POSTGREST_JWT_SECRET'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const calls = [];
  Object.assign(process.env, {
    IS_PRODUCTION: 'false',
    APP_ORIGIN: 'http://temenin.invalid',
    OTP_PEPPER: 'p'.repeat(32),
    POSTGREST_URL: 'http://postgrest.invalid/',
    POSTGREST_JWT_SECRET: 'j'.repeat(32),
  });
  delete process.env.SMTP_URL;
  delete process.env.EMAIL_FROM;
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    calls.push({ url: target, body: JSON.parse(options.body) });
    return target.endsWith('/customer_login_exists')
      ? Response.json(true)
      : Response.json({ sent: true, challenge_id: 'test-challenge' });
  };

  try {
    const request = new Request('http://temenin.invalid/api/auth/customer/request', {
      method: 'POST',
      headers: { origin: 'http://temenin.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'dev-only@temenin.invalid' }),
    });
    const response = await requestCustomerOtp({ request });

    assert.equal(response.status, 202);
    assert.match((await response.json()).message, /123456.*email tidak dikirim/i);
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /\/rpc\/customer_login_exists$/);
    assert.match(calls[1].url, /\/rpc\/request_otp$/);
    assert.equal(calls[1].body.p_code_hash, hashOtp('customer', 'dev-only@temenin.invalid', '123456', process.env.OTP_PEPPER));
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});


test('admin passwords use salted scrypt hashes and enforce password length', async () => {
  const first = await hashAdminPassword('a-long-example-admin-password');
  const second = await hashAdminPassword('a-long-example-admin-password');
  assert.match(first, /^\$scrypt\$16384\$8\$1\$/);
  assert.notEqual(first, second);
  assert.equal(await verifyAdminPassword('a-long-example-admin-password', first), true);
  assert.equal(await verifyAdminPassword('incorrect-password', first), false);
  await assert.rejects(hashAdminPassword('too-short'));
});
