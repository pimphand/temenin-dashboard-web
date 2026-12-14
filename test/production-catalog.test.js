import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const baseline = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
const databaseScript = await readFile(new URL('../scripts/db.mjs', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('the canonical schema excludes prototype data and retains only required default settings', () => {
  assert.doesNotMatch(baseline, /temenin_demo|prototype_content/);
  assert.deepEqual([...baseline.matchAll(/^INSERT INTO ([\w.]+)/gm)].map((match) => match[1]), ['temenin_private.fee_settings']);
  assert.match(baseline, /^INSERT INTO temenin_private\.fee_settings \(id\) VALUES \(1\);$/m);
  assert.match(databaseScript, /No production seed data configured; skipped without inserting demo records/);
  assert.equal(packageJson.scripts['db:seed'], 'node scripts/db.mjs seed');
  assert.equal(packageJson.scripts['db:apply-0022'], undefined);
  assert.doesNotMatch(databaseScript, /historicalMigrationChecksums|0028_remove_demo_schema/);
});
