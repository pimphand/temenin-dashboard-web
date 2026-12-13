import test from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../src/pages/api/customer/postal-code.js';

test('postal code lookup returns normalized matching villages for an authenticated customer', async () => {
  const previousUrl = process.env.POSTAL_CODE_API_URL;
  const originalFetch = globalThis.fetch;
  let requestUrl;
  process.env.POSTAL_CODE_API_URL = 'https://kodepos-sigma.vercel.app/search';
  globalThis.fetch = async (url) => {
    requestUrl = new URL(url);
    return Response.json({
      statusCode: 200,
      code: 'OK',
      data: [
        { code: 63117, village: 'Klegen', district: 'Kartoharjo', regency: 'Madiun', province: 'Jawa Timur' },
        { code: 63117, village: 'Kartoharjo', district: 'Kartoharjo', regency: 'Madiun', province: 'Jawa Timur' },
        { code: 63118, village: 'Other', district: 'Other', regency: 'Other', province: 'Jawa Timur' },
      ],
    });
  };

  try {
    const request = new Request('http://temenin.invalid/api/customer/postal-code', {
      method: 'POST',
      headers: { origin: 'http://temenin.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ postal_code: '63117' }),
    });
    const response = await POST({ locals: { customer: { id: 'customer-id' } }, request });
    assert.equal(response.status, 200);
    assert.equal(requestUrl.searchParams.get('q'), '63117');
    assert.deepEqual((await response.json()).locations, [
      { postal_code: '63117', village: 'Klegen', district: 'Kartoharjo', city: 'Madiun', province: 'Jawa Timur' },
      { postal_code: '63117', village: 'Kartoharjo', district: 'Kartoharjo', city: 'Madiun', province: 'Jawa Timur' },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.POSTAL_CODE_API_URL;
    else process.env.POSTAL_CODE_API_URL = previousUrl;
  }
});

test('postal code lookup rejects invalid input before calling the provider', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; };
  try {
    const request = new Request('http://temenin.invalid/api/customer/postal-code', {
      method: 'POST',
      headers: { origin: 'http://temenin.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ postal_code: '6311' }),
    });
    const response = await POST({ locals: { customer: { id: 'customer-id' } }, request });
    assert.equal(response.status, 400);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('postal code lookup retries once after a transient provider DNS failure', async () => {
  const previousUrl = process.env.POSTAL_CODE_API_URL;
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  process.env.POSTAL_CODE_API_URL = 'https://kodepos-sigma.vercel.app/search';
  globalThis.fetch = async () => {
    attempts++;
    if (attempts === 1) throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    return Response.json({
      statusCode: 200,
      code: 'OK',
      data: [{ code: 63117, village: 'Klegen', district: 'Kartoharjo', regency: 'Madiun', province: 'Jawa Timur' }],
    });
  };

  try {
    const request = new Request('http://temenin.invalid/api/customer/postal-code', {
      method: 'POST',
      headers: { origin: 'http://temenin.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ postal_code: '63117' }),
    });
    const response = await POST({ locals: { customer: { id: 'customer-id' } }, request });
    assert.equal(response.status, 200);
    assert.equal(attempts, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.POSTAL_CODE_API_URL;
    else process.env.POSTAL_CODE_API_URL = previousUrl;
  }
});
