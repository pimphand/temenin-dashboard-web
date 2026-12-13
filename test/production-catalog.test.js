import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isRecognizedPreviousMigrationChecksum } from '../scripts/db.mjs';

const databaseScript = await readFile(new URL('../scripts/db.mjs', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('db:seed is available as a migration-checked no-op until production content is configured', () => {
  assert.doesNotMatch(databaseScript, /parseSeedCsv|splitSeedQueries|prototype_content/);
  assert.match(databaseScript, /async function seed\(client\)/);
  assert.match(databaseScript, /if \(!state\.ledger_exists\) throw new Error\('Run npm run db:migrate successfully before seeding'\)/);
  assert.doesNotMatch(databaseScript, /production_schema_ready/);
  assert.match(databaseScript, /No production seed data configured; skipped without inserting demo records/);
  assert.equal(packageJson.scripts['db:seed'], 'node scripts/db.mjs seed');
  assert.equal(isRecognizedPreviousMigrationChecksum('0028_remove_demo_schema.sql', '185862defffeff7343283cb057b08f49b680a56e604acf2b9729634247154ef6'), true);
  assert.equal(isRecognizedPreviousMigrationChecksum('0028_remove_demo_schema.sql', '23a7c0de95729b7bb2197f2b0107d66858125c43dfd1b80ec56278054d04b372'), true);
});
