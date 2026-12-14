import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('admin customer view exposes only the list fields to admins', async () => {
  const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE VIEW temenin_api\.admin_customers[\s\S]*?c\.name,[\s\S]*?c\.email,[\s\S]*?c\.created_at,[\s\S]*?c\.active,[\s\S]*?FROM \(temenin_api\.customers c/);
  assert.match(migration, /GRANT SELECT ON TABLE temenin_api\.admin_customers TO temenin_admin/);
  assert.doesNotMatch(migration, /GRANT SELECT ON temenin_api\.customers TO temenin_admin/);
});
