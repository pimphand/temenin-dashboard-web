import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('session start requires a talent request and records customer-confirmed server time', async () => {
  const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE temenin_api\.orders \([\s\S]*?start_requested_at timestamp with time zone,[\s\S]*?started_at timestamp with time zone/);
  assert.match(migration, /OLD\.start_requested_at IS NULL OR NEW\.started_at IS NULL/);
  assert.match(migration, /IF TG_OP = 'UPDATE' THEN[\s\S]*?OLD\.started_at IS NOT NULL AND NEW\.status IS DISTINCT FROM OLD\.status/);
  assert.match(migration, /SET status = 'berjalan', started_at = now\(\)/);
  assert.match(migration, /WHERE o\.id = p_order_id AND o\.customer_id = v_customer_id/);
  assert.match(migration, /WHERE pa\.customer_id = v_customer_id/);
  assert.match(migration, /GRANT ALL ON FUNCTION temenin_api\.request_order_start\(p_order_id uuid\) TO temenin_customer/);
  assert.match(migration, /GRANT ALL ON FUNCTION temenin_api\.respond_order_start\(p_order_id uuid, p_confirmed boolean\) TO temenin_customer/);
});
