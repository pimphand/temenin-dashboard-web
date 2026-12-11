import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSettings, duplicateCustomers, parseArgs, summarize } from '../scripts/apply-0022.mjs';

test('operator script defaults to a read-only inspection', () => {
  const options = parseArgs([]);
  assert.equal(options.yes, false);
  assert.equal(options.backupOnly, false);
  assert.equal(options.skipBackup, false);
  assert.equal(options.output, null);
  assert.equal(options.docker, null);
});

test('operator script accepts the documented flags and values', () => {
  const options = parseArgs(['--yes', '--docker', 'postgres18', '--output', 'backups/run.dump', '--postgrest', 'http://127.0.0.1:4323']);
  assert.equal(options.yes, true);
  assert.equal(options.docker, 'postgres18');
  assert.equal(options.output, 'backups/run.dump');
  assert.equal(options.postgrest, 'http://127.0.0.1:4323');
});

test('backup-only implies execution and cannot skip the backup', () => {
  assert.equal(parseArgs(['--backup-only']).yes, true);
  assert.throws(() => parseArgs(['--backup-only', '--skip-backup']), /tidak bisa digabung/);
});

test('operator script rejects unknown flags and missing values', () => {
  assert.throws(() => parseArgs(['--force']), /Argumen tidak dikenal/);
  assert.throws(() => parseArgs(['--output']), /membutuhkan nilai/);
  assert.throws(() => parseArgs(['--docker', '--yes']), /membutuhkan nilai/);
});

test('database settings are parsed without exposing the password', () => {
  const settings = databaseSettings({ MIGRATION_DATABASE_URL: 'postgres://app:secret@db.example:5433/temenin' });
  assert.equal(settings.host, 'db.example');
  assert.equal(settings.port, '5433');
  assert.equal(settings.database, 'temenin');
  assert.equal(settings.user, 'app');
  assert.equal(settings.password, 'secret');
  assert.equal(summarize(settings), 'app@db.example:5433/temenin');
  assert.ok(!summarize(settings).includes('secret'));
});

test('database settings fall back to the PostgREST URL and reject non-postgres URLs', () => {
  assert.equal(databaseSettings({ POSTGREST_DB_URI: 'postgresql://app:pw@127.0.0.1:5432/temenin' }).database, 'temenin');
  assert.throws(() => databaseSettings({}), /MIGRATION_DATABASE_URL/);
  assert.throws(() => databaseSettings({ POSTGREST_DB_URI: 'mysql://app:pw@db/temenin' }), /PostgreSQL/);
});

test('duplicate detection keeps only customers with more than one active order', () => {
  const rows = [
    { customer_id: 'aaaaaaaa-0000-0000-0000-000000000001', active_orders: 1 },
    { customer_id: 'aaaaaaaa-0000-0000-0000-000000000002', active_orders: 2 },
    { customer_id: 'aaaaaaaa-0000-0000-0000-000000000003', active_orders: 3 },
  ];
  assert.deepEqual(duplicateCustomers(rows).map((row) => row.active_orders), [2, 3]);
  assert.deepEqual(duplicateCustomers([]), []);
  assert.deepEqual(duplicateCustomers(undefined), []);
  assert.deepEqual(duplicateCustomers([{ customer_id: 'x', active_orders: '2' }]).length, 1);
});
