import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { normalizeEmail, hashAdminPassword } from '../src/lib/security.js';
import { parseEnvFile, parsePostgresUrl } from './db.mjs';

async function readHidden(prompt) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== 'function') throw new Error('Run this command in an interactive terminal');
  process.stdout.write(prompt);
  input.setRawMode(true);
  input.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') return finish(new Error('Cancelled'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1);
        else if (/^[\x20-\x7e]$/.test(character)) value += character;
      }
    };
    input.on('data', onData);
  });
}

const email = normalizeEmail(process.argv[2]);
if (!email) throw new Error('Usage: npm run admin:set-password -- <admin-email>');
const password = await readHidden('New admin password (12-128 characters): ');
const confirmation = await readHidden('Confirm password: ');
if (password !== confirmation) throw new Error('Passwords do not match');
const passwordHash = await hashAdminPassword(password);
const envFile = parseEnvFile(await readFile(new URL('../.env', import.meta.url), 'utf8'));
const environment = { ...envFile, ...process.env };
const databaseUrl = environment.MIGRATION_DATABASE_URL || environment.POSTGREST_DB_URI;
if (!databaseUrl) throw new Error('Set MIGRATION_DATABASE_URL or POSTGREST_DB_URI in .env');
const client = new Client({ connectionString: parsePostgresUrl(databaseUrl) });
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query('SET LOCAL ROLE temenin_owner');
  const result = await client.query(
    'UPDATE temenin_api.admins SET password_hash = $1 WHERE email = $2 AND active',
    [passwordHash, email],
  );
  if (result.rowCount !== 1) throw new Error('No active admin account found for that email');
  await client.query('COMMIT');
  process.stdout.write('Admin password updated.\n');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await client.end();
}
