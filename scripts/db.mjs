import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { normalizeEmail } from '../src/lib/security.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationDir = join(root, 'db', 'migrations');
const seedDir = join(root, 'db', 'seeds');
const migrationLock = "SELECT pg_advisory_lock(hashtextextended('temenin_db_migrations', 0))";
const releaseMigrationLock = "SELECT pg_advisory_unlock(hashtextextended('temenin_db_migrations', 0))";

const historicalMigrationChecksums = {
  '0001_temenin_auth.sql': ['b7ef78abc5dc669203911e5b11812f72f9a83e86222b6a577c89e4deacdd7614'],
  '0002_demo_content.sql': ['7db003c36b71a9d1f1b9dfc29e3a082b923173c5a66ba8a26e52c6ba98738005'],
  '0003_otp_resend_backoff.sql': ['3df210fc98477437ca034112026d9ecd52cab0b275d08906c440583cd98207ef'],
  '0004_public_image_urls.sql': ['aee99836498e6c47b8493a109b7893ad6b82eefb1e0d1ea32358d92a678f3e1f'],
  '0005_public_categories.sql': ['4550d9d55813370486e7936a8019b56099b1e51ccd73036bfcbd2961ef535658'],
  '0006_public_partners.sql': ['6965ba11a93da1c894be031c109663d89cf749fba19e839816f7b882f1f9a4b4'],
  '0007_admin_password_auth.sql': ['9a9ee73cf964bc1fa21a595b908bfb32dafa549a791f42b35afaebc8f00534f0'],
  '0008_admin_prototype_management.sql': ['2847d3584511820d25a01a3200d671b61fc3ae35e5e3de59c452a475312e8a84'],
  '0009_admin_fee_settings.sql': ['5b7ff5bdd5266e642824a0d63768143befc579e3dbed537e69076a45c3be052b'],
  '0010_single_app_fee.sql': ['7ff8b772a4f65a4237982a7781d75923d1dede559ddc46b40dc734ac53ac1630'],
  '0011_order_accounting.sql': ['e440189dc1b78a109076433f1b3dccf17a2ce06e9e7cb33bf3f1f54169a3752c'],
  '0012_admin_partner_report_access.sql': ['d40706d788f911412d71e5792f3f9f22d4f4a8876c7dd3ea6cc89a70f1fe3f3f'],
  '0013_production_orders.sql': ['8d4297fc0afa463661851f1934d7f476171906823f0b6e2948843aa60dfc5da8', '504032aab1de7a6222d48f12f69a97066c7d3abc08bf758c8b0075dfe3f3925a'],
  '0014_shared_partners.sql': ['08d072bfdb52ee36ad3e65a2ee1d84061ceb9599e0d57d0e08f2efc4f5e3fe1c'],
};

const previousMigrationChecksums = {
  '0001_temenin_auth.sql': ['906c1f357f071ef15fe9ad9b5674d5d7a29a080660788975e5b4c49e6be7b5c2'],
};

export function isRecognizedHistoricalMigrationChecksum(name, checksum) {
  return historicalMigrationChecksums[name]?.includes(checksum) ?? false;
}

export function isRecognizedPreviousMigrationChecksum(name, checksum) {
  return previousMigrationChecksums[name]?.includes(checksum) ?? false;
}

export function isRecognizedConsolidatedMigrationHistory(applied) {
  return Object.keys(historicalMigrationChecksums).every((name) =>
    isRecognizedHistoricalMigrationChecksum(name, applied.get(name)));
}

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

export function parseSeedCsv(contents) {
  const rows = contents.trimEnd().split(/\r?\n/);
  if (rows[0] !== 'seed_id,payload' || rows.length !== 2) throw new Error('Prototype seed CSV must contain one data row');
  const fields = /^"((?:[^"]|"")*)","((?:[^"]|"")*)"$/.exec(rows[1]);
  if (!fields) throw new Error('Prototype seed CSV row is malformed');
  const seedId = fields[1].replaceAll('""', '"');
  const payload = JSON.parse(fields[2].replaceAll('""', '"'));
  if (seedId !== 'temenin-prototype-v1' || !payload || Array.isArray(payload) || typeof payload !== 'object') {
    throw new Error('Prototype seed CSV has an unexpected seed identifier or payload');
  }
  return { seedId, payload };
}

export function splitSeedQueries(contents) {
  const sections = contents.split(/^-- @query\s*$/m);
  if (sections[0].trim()) throw new Error('Seed SQL must start with a query marker');
  const queries = sections.slice(1).map((query) => query.trim()).filter(Boolean);
  if (!queries.length || queries.some((query) => query.startsWith('\\'))) {
    throw new Error('Seed SQL contains no queries or a psql-only command');
  }
  return queries;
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
      EXISTS (SELECT 1 FROM pg_namespace WHERE nspname IN ('temenin_api', 'temenin_private', 'temenin_demo')) AS app_schemas_exist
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
  const hasLegacyHistory = appliedRows.some(({ name, checksum }) =>
    isRecognizedHistoricalMigrationChecksum(name, checksum));

  if (hasLegacyHistory) {
    const legacyNames = new Set(Object.keys(historicalMigrationChecksums));
    if (!isRecognizedConsolidatedMigrationHistory(applied)
      || [...applied.keys()].some((name) => !legacyNames.has(name) && !available.has(name))) {
      throw new Error('Database has partial pre-consolidation migration history; inspect it before initializing the consolidated schema');
    }
    process.stdout.write('recognized complete pre-consolidation migration history; checking additive migrations\n');
  } else {
    for (const name of applied.keys()) {
      if (!available.has(name)) throw new Error('Migration history contains unknown file: ' + name);
    }
  }
  for (const migration of migrations) {
    if (applied.has(migration.name)) {
      if (applied.get(migration.name) !== migration.checksum) {
        if (isRecognizedHistoricalMigrationChecksum(migration.name, applied.get(migration.name))) {
          process.stdout.write(`recognized historical migration checksum: ${migration.name}\n`);
          continue;
        }
        if (isRecognizedPreviousMigrationChecksum(migration.name, applied.get(migration.name))) {
          process.stdout.write(`recognized previous migration checksum: ${migration.name}\n`);
          continue;
        }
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

  const { rows: [migrationState] } = await client.query(`
    SELECT count(*)::integer AS applied_count FROM temenin_meta.schema_migrations
    WHERE name IN ('0001_temenin_auth.sql', '0002_demo_content.sql')
  `);
  if (migrationState.applied_count !== 2) throw new Error('Run npm run db:migrate successfully before seeding');

  const { seedId, payload } = parseSeedCsv(await readFile(join(seedDir, '0001_prototype_content.csv'), 'utf8'));
  const queries = splitSeedQueries(await readFile(join(seedDir, '0001_prototype_content.sql'), 'utf8'));
  const source = 'WITH prototype_seed_import AS (SELECT $2::text AS seed_id, $1::jsonb AS payload)\n';

  await inTransaction(client, async () => {
    await client.query('SET LOCAL ROLE temenin_owner');
    for (const query of queries) {
      await client.query(`${source}${query}`, [JSON.stringify(payload), seedId]);
    }
  });
  process.stdout.write(`seeded: ${seedId}\n`);
}

async function main() {
  const action = process.argv[2];
  if (!['migrate', 'seed', 'seed-admin'].includes(action)) throw new Error('Usage: npm run db:migrate | npm run db:seed | npm run db:seed-admin -- <email> <name>');
  const environment = await readEnvironment();
  if (action === 'seed-admin') {
    const email = normalizeEmail(process.argv[3]);
    const name = typeof process.argv[4] === 'string' ? process.argv[4].trim() : '';
    if (!email || !name || name.length > 120) throw new Error('Usage: npm run db:seed-admin -- <valid-email> <name up to 120 characters>');
    await withDatabase(environment, (client) => seedAdmin(client, email, name));
    return;
  }
  await withDatabase(environment, (client) => action === 'migrate' ? migrate(client) : seed(client));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
