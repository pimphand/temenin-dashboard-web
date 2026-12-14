import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { normalizeEmail } from '../src/lib/security.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationDir = join(root, 'db', 'migrations');
const migrationLock = "SELECT pg_advisory_lock(hashtextextended('temenin_db_migrations', 0))";
const releaseMigrationLock = "SELECT pg_advisory_unlock(hashtextextended('temenin_db_migrations', 0))";

export function parseEnvFile(contents) {
  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || match[1].startsWith('#')) continue;
    let value = match[2];
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trimEnd();
    }
    values[match[1]] = value;
  }
  return values;
}

export function parsePostgresUrl(value) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Database URL must use PostgreSQL');
  if (!url.hostname || !url.pathname.slice(1) || !url.username) {
    throw new Error('Database URL must include host, database, and user');
  }
  return value;
}

async function readEnvironment() {
  let fileValues = {};
  try {
    fileValues = parseEnvFile(await readFile(join(root, '.env'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { ...fileValues, ...process.env };
}

async function withDatabase(environment, callback) {
  const databaseUrl = environment.MIGRATION_DATABASE_URL || environment.POSTGREST_DB_URI;
  if (!databaseUrl) throw new Error('Set MIGRATION_DATABASE_URL or POSTGREST_DB_URI in .env');
  if (!environment.MIGRATION_DATABASE_URL) {
    process.stderr.write('Using POSTGREST_DB_URI from .env; the configured role must have the required migration privileges.\n');
  }

  const client = new Client({
    connectionString: parsePostgresUrl(databaseUrl),
    application_name: 'temenin-db-scripts',
  });
  let connected = false;
  let locked = false;
  try {
    await client.connect();
    connected = true;
    await client.query(migrationLock);
    locked = true;
    return await callback(client);
  } finally {
    if (connected) {
      if (locked) await client.query(releaseMigrationLock).catch(() => {});
      await client.end();
    }
  }
}

async function migrationFiles() {
  const names = (await readdir(migrationDir)).filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  return Promise.all(names.map(async (name) => {
    const contents = await readFile(join(migrationDir, name), 'utf8');
    return { name, contents, checksum: createHash('sha256').update(contents).digest('hex') };
  }));
}

async function inTransaction(client, callback) {
  await client.query('BEGIN');
  try {
    const result = await callback();
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function migrate(client) {
  const { rows: [state] } = await client.query(`
    SELECT to_regclass('temenin_meta.schema_migrations') IS NOT NULL AS ledger_exists,
      to_regnamespace('temenin_meta') IS NOT NULL AS meta_schema_exists,
      EXISTS (SELECT 1 FROM pg_namespace WHERE nspname IN ('temenin_api', 'temenin_private')) AS app_schemas_exist
  `);

  if (!state.ledger_exists) {
    if (state.meta_schema_exists || state.app_schemas_exist) {
      throw new Error('Temenin schemas exist without migration history; inspect the database before continuing');
    }
    await inTransaction(client, async () => {
      await client.query(`
        CREATE SCHEMA temenin_meta;
        CREATE TABLE temenin_meta.schema_migrations (
          name text PRIMARY KEY,
          checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
          applied_at timestamptz NOT NULL DEFAULT now()
        );
        REVOKE ALL ON SCHEMA temenin_meta FROM PUBLIC;
        REVOKE ALL ON ALL TABLES IN SCHEMA temenin_meta FROM PUBLIC;
      `);
    });
  }

  const migrations = await migrationFiles();
  const { rows: appliedRows } = await client.query('SELECT name, checksum FROM temenin_meta.schema_migrations ORDER BY name');
  const applied = new Map(appliedRows.map(({ name, checksum }) => [name, checksum]));
  const available = new Set(migrations.map(({ name }) => name));
  for (const [name] of applied) {
    if (!available.has(name)) throw new Error("Migration history contains unknown file: " + name);
  }
  for (const migration of migrations) {
    if (applied.has(migration.name)) {
      if (applied.get(migration.name) !== migration.checksum) {
        throw new Error(`Applied migration was edited: ${migration.name}`);
      }
      process.stdout.write(`already applied: ${migration.name}\n`);
      continue;
    }

    await inTransaction(client, async () => {
      await client.query(migration.contents);
      await client.query(
        'INSERT INTO temenin_meta.schema_migrations (name, checksum) VALUES ($1, $2)',
        [migration.name, migration.checksum],
      );
    });
    process.stdout.write(`applied: ${migration.name}\n`);
  }
}

async function seedAdmin(client, email, name) {
  const { rows: [state] } = await client.query("SELECT to_regclass('temenin_api.admins') IS NOT NULL AS admins_exists");
  if (!state.admins_exists) throw new Error('Run npm run db:migrate before seeding an admin account');

  const { rows } = await inTransaction(client, async () => {
    await client.query('SET LOCAL ROLE temenin_owner');
    return client.query(
      'INSERT INTO temenin_api.admins (email, name) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id',
      [email, name],
    );
  });
  process.stdout.write(rows.length ? 'admin account created; set its password with npm run admin:set-password\n' : 'admin account already exists; no changes made\n');
}

async function seed(client) {
  const { rows: [state] } = await client.query(`
    SELECT to_regclass('temenin_meta.schema_migrations') IS NOT NULL AS ledger_exists
  `);
  if (!state.ledger_exists) throw new Error('Run npm run db:migrate successfully before seeding');
  process.stdout.write('No production seed data configured; skipped without inserting demo records.\n');
}

async function main() {
  const action = process.argv[2];
  if (!['migrate', 'seed', 'seed-admin'].includes(action)) throw new Error('Usage: npm run db:migrate | npm run db:seed | npm run db:seed-admin -- <email> <name>');
  const environment = await readEnvironment();
  if (action === 'seed') {
    await withDatabase(environment, seed);
    return;
  }
  if (action === 'seed-admin') {
    const email = normalizeEmail(process.argv[3]);
    const name = typeof process.argv[4] === 'string' ? process.argv[4].trim() : '';
    if (!email || !name || name.length > 120) throw new Error('Usage: npm run db:seed-admin -- <valid-email> <name up to 120 characters>');
    await withDatabase(environment, (client) => seedAdmin(client, email, name));
    return;
  }
  await withDatabase(environment, migrate);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
