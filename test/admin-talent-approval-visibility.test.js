import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const baseline = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');

test('admin approval activates the linked talent profile in the private schema', () => {
  assert.match(baseline, /IF NEW\.status = 'approved' AND OLD\.status IS DISTINCT FROM NEW\.status/);
  assert.match(baseline, /UPDATE temenin_private\.talents\s+SET active = true, verified = true\s+WHERE id = NEW\.partner_id/);
  assert.match(baseline, /AFTER UPDATE OF status ON temenin_private\.talent_applications[\s\S]*?EXECUTE FUNCTION temenin_private\.activate_approved_talent\(\)/);
  assert.doesNotMatch(baseline, /temenin_demo/);
});
