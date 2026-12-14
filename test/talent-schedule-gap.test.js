import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('talent schedule gap defaults to two hours and orders serialize against the same talent', async () => {
  const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE temenin_private\.talents \([\s\S]*?schedule_gap_hours smallint DEFAULT 2 NOT NULL[\s\S]*?talents_schedule_gap_hours_check CHECK \(\(\(schedule_gap_hours >= 2\) AND \(schedule_gap_hours <= 24\)\)\)/);
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\('talent-schedule:' \|\| p_partner_id::text, 0\)\)/);
  assert.match(migration, /o\.service_date BETWEEN p_service_date - 2 AND p_service_date \+ 2/);
  assert.match(migration, /o\.status NOT IN \('selesai', 'ditolak_admin', 'dibatalkan_customer'\)[\s\S]*?v_start_at \+ \(p_duration_hours \+ v_schedule_gap_hours\) \* interval '1 hour'[\s\S]*?> v_start_at/);
  assert.match(migration, /RAISE SQLSTATE 'PT409' USING MESSAGE = 'schedule_conflict'/);
  assert.match(migration, /FROM temenin_private\.customer_profiles p[\s\S]*?p\.verified_at IS NOT NULL[\s\S]*?RAISE SQLSTATE 'PT403' USING MESSAGE = 'customer_profile_unverified'/);
});

test('talent schedule settings derive the editable profile from the authenticated subject', async () => {
  const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  const rpc = migration.match(/CREATE FUNCTION temenin_api\.update_own_talent_schedule_gap\([\s\S]*?\n\$\$;/)?.[0];
  assert.ok(rpc);
  assert.match(rpc, /WHERE pa\.customer_id = temenin_private\.request_subject\(\)/);
  assert.match(rpc, /WHERE t\.id = v_partner_id/);
  assert.doesNotMatch(rpc, /p_partner_id/);
});
