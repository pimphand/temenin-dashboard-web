import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { POST } from '../src/pages/api/admin/talent-applications/[id]/reject.js';

const applicationId = '11111111-1111-4111-8111-111111111111';

function context({ origin = 'https://temenin.invalid', admin = { id: 'admin-id' } } = {}) {
  return {
    locals: { admin },
    params: { id: applicationId },
    request: new Request(`https://temenin.invalid/api/admin/talent-applications/${applicationId}/reject`, {
      method: 'POST',
      headers: { origin },
    }),
  };
}

test('admin rejection uses the restricted database RPC and rejects cross-origin writes', async () => {
  const previousUrl = process.env.POSTGREST_URL;
  const previousSecret = process.env.POSTGREST_JWT_SECRET;
  const originalFetch = globalThis.fetch;
  let calls = 0;
  process.env.POSTGREST_URL = 'https://postgrest.invalid';
  process.env.POSTGREST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  globalThis.fetch = async (url, options) => {
    calls += 1;
    assert.equal(new URL(url).pathname, '/rpc/reject_talent_application');
    assert.deepEqual(JSON.parse(options.body), { p_id: applicationId });
    return new Response('{"rejected":true}');
  };
  try {
    const response = await POST(context());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { rejected: true });
    const denied = await POST(context({ origin: 'https://attacker.invalid' }));
    assert.equal(denied.status, 403);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.POSTGREST_URL;
    else process.env.POSTGREST_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.POSTGREST_JWT_SECRET;
    else process.env.POSTGREST_JWT_SECRET = previousSecret;
  }
});

test('rejection migration permits rejected applications and grants the decision RPC only to admins', async () => {
  const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  assert.match(migration, /talent_applications_status_check CHECK \(\(status = ANY \(ARRAY\['pending'::text, 'approved'::text, 'rejected'::text\]\)\)\)/);
  assert.match(migration, /CREATE FUNCTION temenin_api\.reject_talent_application\(p_id uuid\)/);
  assert.match(migration, /GRANT ALL ON FUNCTION temenin_api\.reject_talent_application\(p_id uuid\) TO temenin_admin/);
});
