import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isRecognizedPreviousMigrationChecksum } from '../scripts/db.mjs';

const migration = await readFile(new URL('../db/migrations/0028_remove_demo_schema.sql', import.meta.url), 'utf8');
const databaseScript = await readFile(new URL('../scripts/db.mjs', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('the production catalog migration protects live production relations while removing prototype rows', () => {
  assert.match(migration, /IF EXISTS \(SELECT 1 FROM temenin_api\.orders\)/);
  assert.match(migration, /OR EXISTS \(SELECT 1 FROM temenin_private\.partner_accounts\)/);
  assert.match(migration, /OR EXISTS \(SELECT 1 FROM temenin_private\.order_transactions\)/);
  assert.match(migration, /OR EXISTS \(SELECT 1 FROM temenin_private\.talent_applications\)/);
  assert.match(migration, /RAISE EXCEPTION 'Cannot remove the prototype catalog/);
  assert.match(migration, /DELETE FROM temenin_demo\.orders/);
  assert.match(migration, /DELETE FROM temenin_demo\.partner_categories/);
  assert.match(migration, /DELETE FROM temenin_demo\.talents/);
  assert.match(migration, /DELETE FROM temenin_demo\.categories/);
  assert.match(migration, /ALTER TABLE temenin_demo\.talents SET SCHEMA temenin_private/);
  assert.match(migration, /DROP SCHEMA temenin_demo CASCADE/);
});

test('the migration redirects stored routines and removes demo-only admin endpoints', () => {
  assert.match(migration, /replace\(function_definition, 'temenin_demo\.', 'temenin_private\.'\)/);
  assert.match(migration, /pg_get_functiondef\(p\.oid\) LIKE '%temenin_demo%'/);
  assert.match(migration, /DROP VIEW temenin_api\.admin_orders, temenin_api\.admin_order_details/);
  assert.match(migration, /REVOKE ALL ON temenin_private\.categories, temenin_private\.talents/);
});

test('db:seed is available as a migration-checked no-op until production content is configured', () => {
  assert.doesNotMatch(databaseScript, /parseSeedCsv|splitSeedQueries|prototype_content/);
  assert.match(databaseScript, /async function seed\(client\)/);
  assert.match(databaseScript, /No production seed data configured; skipped without inserting demo records/);
  assert.equal(packageJson.scripts['db:seed'], 'node scripts/db.mjs seed');
  assert.equal(isRecognizedPreviousMigrationChecksum('0028_remove_demo_schema.sql', '185862defffeff7343283cb057b08f49b680a56e604acf2b9729634247154ef6'), true);
  assert.equal(isRecognizedPreviousMigrationChecksum('0028_remove_demo_schema.sql', '23a7c0de95729b7bb2197f2b0107d66858125c43dfd1b80ec56278054d04b372'), true);
});
