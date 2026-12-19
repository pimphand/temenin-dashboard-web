import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { POST } from '../src/pages/api/auth/customer/request.js';

const envNames = ['IS_PRODUCTION', 'OTP_PEPPER', 'POSTGREST_URL', 'POSTGREST_JWT_SECRET'];

function setEnvironment(values) {
  const previous = new Map(envNames.map((name) => [name, process.env[name]]));
  for (const name of envNames) delete process.env[name];
  Object.assign(process.env, values);
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

function postLoginRequest() {
  return new Request('https://temenin.invalid/api/auth/customer/request', {
    method: 'POST',
    headers: { origin: 'https://temenin.invalid', 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'customer@example.invalid' }),
  });
}

test('customer login stops before OTP when the email has no active account', async () => {
  const restoreEnvironment = setEnvironment({
    IS_PRODUCTION: 'false',
    OTP_PEPPER: 'p'.repeat(32),
    POSTGREST_URL: 'https://postgrest.invalid',
    POSTGREST_JWT_SECRET: 'j'.repeat(32),
  });
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return Response.json(false);
  };

  try {
    const response = await POST({ request: postLoginRequest() });

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'customer_not_registered' });
    assert.deepEqual(calls, ['https://postgrest.invalid/rpc/customer_login_exists']);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});

test('registered customer login continues to the OTP request', async () => {
  const restoreEnvironment = setEnvironment({
    IS_PRODUCTION: 'false',
    OTP_PEPPER: 'p'.repeat(32),
    POSTGREST_URL: 'https://postgrest.invalid',
    POSTGREST_JWT_SECRET: 'j'.repeat(32),
  });
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    const target = String(url);
    calls.push(target);
    return target.endsWith('/customer_login_exists')
      ? Response.json(true)
      : Response.json({ sent: true, challenge_id: 'challenge' });
  };

  try {
    const response = await POST({ request: postLoginRequest() });

    assert.equal(response.status, 202);
    assert.deepEqual(calls, [
      'https://postgrest.invalid/rpc/customer_login_exists',
      'https://postgrest.invalid/rpc/request_otp',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});

test('unregistered customer login shows an inline message and does not save OTP state', async () => {
  const page = await readFile(new URL('../src/pages/login.astro', import.meta.url), 'utf8');
  const errorBranch = page.indexOf("response.status === 404");
  const saveState = page.indexOf('saveOtpState(mode, payload.email');

  assert.notEqual(errorBranch, -1);
  assert.match(page, /Email belum terdaftar\. Pilih Daftar untuk membuat akun\./);
  assert.ok(errorBranch < saveState);
});

test('customer login lookup migration grants only the auth role', async () => {
  const migration = await readFile(new URL('../db/migrations/0002_customer_login_lookup.sql', import.meta.url), 'utf8');

  assert.match(migration, /CREATE FUNCTION temenin_api\.customer_login_exists\(p_email text\) RETURNS boolean/);
  assert.match(migration, /SECURITY DEFINER[\s\S]*SET search_path TO 'pg_catalog', 'temenin_api', 'pg_temp'/);
  assert.match(migration, /REVOKE ALL ON FUNCTION temenin_api\.customer_login_exists\(p_email text\) FROM PUBLIC/);
  assert.match(migration, /GRANT ALL ON FUNCTION temenin_api\.customer_login_exists\(p_email text\) TO temenin_auth/);
});
