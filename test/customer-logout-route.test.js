import test from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../src/pages/api/auth/customer/logout.js';

test('customer logout clears the cookie even when session revocation is unavailable', async () => {
  const previousPostgrestUrl = process.env.POSTGREST_URL;
  const deletedCookies = [];
  process.env.POSTGREST_URL = '';

  try {
    const response = await POST({
      request: new Request('https://temenin.invalid/api/auth/customer/logout', {
        method: 'POST',
        headers: { origin: 'https://temenin.invalid' },
      }),
      cookies: {
        get: () => ({ value: 'a'.repeat(43) }),
        delete: (name, options) => deletedCookies.push({ name, options }),
      },
    });

    assert.equal(response.status, 503);
    assert.equal(deletedCookies[0].name, 'temenin_customer_session');
    assert.equal(deletedCookies[0].options.path, '/');
  } finally {
    if (previousPostgrestUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousPostgrestUrl;
  }
});
