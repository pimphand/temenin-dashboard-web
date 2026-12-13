import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('customer profile verification is private, admin-controlled, and invalidated by profile changes', async () => {
  const migration = await readFile(new URL('../db/migrations/0037_customer_order_verification.sql', import.meta.url), 'utf8');
  assert.match(migration, /ADD COLUMN verified_at timestamptz/);
  assert.match(migration, /CREATE VIEW temenin_api\.own_customer_profile[\s\S]*?WHERE c\.id = temenin_private\.request_subject\(\) AND c\.active/);
  assert.match(migration, /GRANT SELECT ON temenin_api\.own_customer_profile TO temenin_customer/);
  assert.match(migration, /CREATE FUNCTION temenin_api\.verify_customer_profile[\s\S]*?p\.ktp_storage_key IS NOT NULL[\s\S]*?cardinality\(p\.photo_storage_keys\) = 3/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION temenin_api\.verify_customer_profile\(uuid\)[\s\S]*?TO temenin_admin/);
  assert.match(migration, /invalidate_customer_profile_verification[\s\S]*?IS DISTINCT FROM[\s\S]*?NEW\.verified_at := NULL/);
  assert.match(migration, /invalidate_customer_verification_on_name_change[\s\S]*?SET verified_at = NULL/);
});

test('approved customer profiles keep approval and lock KTP while allowing photo replacement', async () => {
  const migration = await readFile(new URL('../db/migrations/0047_customer_profile_approval_guard.sql', import.meta.url), 'utf8');
  assert.match(migration, /DROP TRIGGER customer_profile_verification_guard/);
  assert.match(migration, /DROP TRIGGER customer_name_verification_guard/);
  assert.match(migration, /OLD\.verified_at IS NOT NULL[\s\S]*?ROW\(NEW\.ktp_storage_key, NEW\.ktp_mime\)[\s\S]*?RAISE SQLSTATE 'PT403'/);
  assert.match(migration, /CREATE TRIGGER customer_profile_verified_ktp_guard/);
  assert.match(migration, /NEW\.updated_at := now\(\)/);
  assert.doesNotMatch(migration, /NEW\.verified_at := NULL/);
});

test('database order creation requires a complete verified profile before inserting', async () => {
  const migration = await readFile(new URL('../db/migrations/0037_customer_order_verification.sql', import.meta.url), 'utf8');
  const functionSql = migration.slice(migration.indexOf('CREATE OR REPLACE FUNCTION temenin_api.create_customer_order'));
  assert.match(functionSql, /FROM temenin_private\.customer_profiles p[\s\S]*?p\.verified_at IS NOT NULL[\s\S]*?cardinality\(p\.photo_storage_keys\) = 3[\s\S]*?FOR SHARE[\s\S]*?customer_profile_unverified/);
  assert.match(functionSql, /INSERT INTO temenin_api\.orders/);
  assert.match(functionSql, /talent_cannot_order[\s\S]*?order_pending/);

  const nextMigration = await readFile(new URL('../db/migrations/0038_talent_schedule_gap.sql', import.meta.url), 'utf8');
  assert.match(nextMigration, /customer_profiles p[\s\S]*?verified_at IS NOT NULL[\s\S]*?customer_profile_unverified/);
});
