import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('admin customer view exposes only the list fields to admins', async () => {
  const migration = await readFile(new URL('../db/migrations/0033_admin_customer_list.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE VIEW temenin_api\.admin_customers[\s\S]*?SELECT name, email, created_at, active\s+FROM temenin_api\.customers/);
  assert.match(migration, /REVOKE ALL ON temenin_api\.admin_customers[\s\S]*?FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin/);
  assert.match(migration, /GRANT SELECT ON temenin_api\.admin_customers TO temenin_admin/);
  assert.doesNotMatch(migration, /GRANT SELECT ON temenin_api\.customers TO temenin_admin/);
});
