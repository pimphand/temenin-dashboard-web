import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { parseEnvFile, parsePostgresUrl } from '../scripts/db.mjs';

test('environment parser reads quoted and unquoted values without shell expansion', () => {
  const env = parseEnvFile([
    '# ignored',
    'POSTGREST_DB_URI=postgresql://user:pass%24word@localhost:5432/temenin',
    'EMAIL_FROM="notifications@temenin.invalid"',
    'EMPTY=',
  ].join('\n'));
  assert.equal(env.POSTGREST_DB_URI, 'postgresql://user:pass%24word@localhost:5432/temenin');
  assert.equal(env.EMAIL_FROM, 'notifications@temenin.invalid');
  assert.equal(env.EMPTY, '');
});

test('PostgreSQL URI parser validates the connection string for the Node driver', () => {
  const connection = parsePostgresUrl('postgresql://migration:pa%3Ass@127.0.0.1:55432/temenin?sslmode=require');
  assert.equal(connection, 'postgresql://migration:pa%3Ass@127.0.0.1:55432/temenin?sslmode=require');
  assert.throws(() => parsePostgresUrl('http://localhost/database'));
  assert.throws(() => parsePostgresUrl('postgresql://localhost/temenin'));
});

test('fresh installs use the canonical baseline and additive migrations without duplicate SQL objects', async () => {
  const migrationDir = new URL('../db/migrations/', import.meta.url);
  const files = (await readdir(migrationDir)).filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name));
  assert.deepEqual(files.sort(), ['0001_consolidated_baseline.sql', '0002_customer_login_lookup.sql']);

  const sql = await readFile(new URL('../db/migrations/0001_consolidated_baseline.sql', import.meta.url), 'utf8');
  assert.doesNotMatch(sql, /temenin_demo|temenin_meta|\\(?:restrict|unrestrict)/);
  assert.doesNotMatch(sql, /CREATE OR REPLACE/);
  assert.match(sql, /SET LOCAL ROLE temenin_owner/);
  assert.match(sql, /CREATE FUNCTION temenin_api\.lookup_admin_password\(p_email text, p_source text\)/);
  assert.doesNotMatch(sql, /CREATE FUNCTION temenin_api\.lookup_admin_password\(p_email text\)/);
  assert.match(sql, /CREATE FUNCTION temenin_api\.update_own_talent_profile\([^\n]*p_image_url text\)/);
  assert.doesNotMatch(sql, /CREATE FUNCTION temenin_api\.update_own_talent_profile\([^\n]*p_hobbies text\[\]\) RETURNS TABLE/);

  const functionIds = [...sql.matchAll(/^CREATE FUNCTION ([^(]+)\((.*?)\) RETURNS/gm)]
    .map((match) => `${match[1]}(${match[2]})`);
  const relations = [...sql.matchAll(/^CREATE (?:TABLE|VIEW) ([^ (\n]+)/gm)].map((match) => match[1]);
  assert.equal(new Set(functionIds).size, functionIds.length);
  assert.equal(new Set(relations).size, relations.length);
  assert.deepEqual([...sql.matchAll(/^INSERT INTO ([^ (\n]+)/gm)].map((match) => match[1]), [
    'temenin_private.fee_settings',
  ]);
});
