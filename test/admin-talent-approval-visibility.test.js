import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('admin approval activates and verifies the linked talent profile', async () => {
  const migration = await readFile(new URL('../db/migrations/0034_approved_talent_visibility.sql', import.meta.url), 'utf8');
  assert.match(migration, /IF NEW\.status = 'approved' AND OLD\.status IS DISTINCT FROM NEW\.status/);
  assert.match(migration, /UPDATE temenin_demo\.talents\s+SET active = true, verified = true\s+WHERE id = NEW\.partner_id/);
  assert.match(migration, /AFTER UPDATE OF status ON temenin_private\.talent_applications[\s\S]*?EXECUTE FUNCTION temenin_private\.activate_approved_talent\(\)/);
});

test('approval migration updates talent in the active private schema', async () => {
  const migration = await readFile(new URL('../db/migrations/0039_fix_talent_approval_schema.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE OR REPLACE FUNCTION temenin_private\.activate_approved_talent\(\)/);
  assert.match(migration, /UPDATE temenin_private\.talents\s+SET active = true, verified = true\s+WHERE id = NEW\.partner_id/);
  assert.doesNotMatch(migration, /temenin_demo/);
});
