import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');

test('snapshots order pricing and creates one non-cash earning when status first becomes complete', () => {
  assert.match(migration, /hourly_rate_snapshot integer/);
  assert.match(migration, /\(\(earning_amount_snapshot\)::bigint = \(\(hourly_rate_snapshot\)::bigint \* duration_hours\)\)/);
  assert.match(migration, /CREATE TRIGGER production_order_earning_snapshot\s+BEFORE INSERT OR UPDATE ON temenin_api\.orders/);
  assert.match(migration, /OLD\.status IS NOT DISTINCT FROM NEW\.status OR NEW\.status <> 'selesai'/);
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\('temenin:order:' \|\| NEW\.id::text, 0\)\)/);
  assert.match(migration, /'order-completed:' \|\| NEW\.id::text/);
  assert.match(migration, /order_transactions_one_earning_per_order/);
  assert.match(migration, /'earning', NEW\.earning_amount_snapshot, v_fee/);
  assert.match(migration, /NULL, NULL, false\);/);
});

test('existing verified-payment and payout ledger reports remain compatible with automatic earnings', () => {
  assert.match(migration, /kind IN \('payment', 'earning'\)/);
  assert.match(migration, /p_kind := 'collection'/);
  assert.match(migration, /OR \(t\.kind = 'collection'::text\)\) THEN t\.amount/);
  assert.match(migration, /coalesce\(a\.name, 'Otomatis'\)/);
  assert.match(migration, /CREATE TABLE temenin_private\.order_transactions \([\s\S]*?admin_id uuid,/);
});
