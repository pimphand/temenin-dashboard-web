import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('session start requires a talent request and records customer-confirmed server time', async () => {
  const migration = await readFile(new URL('../db/migrations/0040_order_start_confirmation.sql', import.meta.url), 'utf8');
  assert.match(migration, /ADD COLUMN start_requested_at timestamptz,[\s\S]*ADD COLUMN started_at timestamptz/);
  assert.match(migration, /SET started_at = updated_at\s+WHERE status = 'berjalan'/);
  assert.match(migration, /OLD\.start_requested_at IS NULL OR NEW\.started_at IS NULL/);
  assert.match(migration, /IF TG_OP = 'UPDATE' THEN[\s\S]*?OLD\.started_at IS NOT NULL AND NEW\.status IS DISTINCT FROM OLD\.status/);
  assert.match(migration, /SET status = 'berjalan', started_at = now\(\)/);
  assert.match(migration, /WHERE o\.id = p_order_id AND o\.customer_id = v_customer_id/);
  assert.match(migration, /WHERE pa\.customer_id = v_customer_id/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION temenin_api\.request_order_start\(uuid\),[\s\S]*temenin_api\.respond_order_start\(uuid, boolean\) TO temenin_customer/);
});
