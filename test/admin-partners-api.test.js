import test from 'node:test';
import assert from 'node:assert/strict';
import { GET as getPartners } from '../src/pages/api/admin/partners/index.js';

test('admin partner list reads the shared partner schema without a production marker', async (t) => {
  const previousFetch = globalThis.fetch;
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  process.env.POSTGREST_URL = 'http://postgrest.invalid/';
  process.env.POSTGREST_JWT_SECRET = 'x'.repeat(32);
  let requestedFields = '';
  globalThis.fetch = async (input) => {
    requestedFields = new URL(input).searchParams.get('select') || '';
    if (requestedFields.split(',').includes('is_production')) {
      return new Response(JSON.stringify({ code: '42703', message: 'column does not exist' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
  });

  const response = await getPartners({
    locals: { admin: { id: 'admin-id' } },
    request: new Request('https://temenin.invalid/api/admin/partners'),
  });

  assert.equal(response.status, 200);
  assert.equal((await response.json()).partners.length, 0);
  assert.equal(requestedFields.split(',').includes('is_production'), false);
});
