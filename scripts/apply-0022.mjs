import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { parseEnvFile, parsePostgresUrl } from './db.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationName = '0022_hardening_login_order_upload.sql';
const indexName = 'production_orders_one_active_per_customer_idx';
const schemas = ['temenin_api', 'temenin_private', 'temenin_meta', 'temenin_demo'];
const probeEmail = 'operator-probe@example.invalid';

const usage = `Usage: npm run db:apply-0022 [-- --yes] [--skip-backup] [--backup-only] [options]

  --yes             Jalankan backup, migrasi, dan verifikasi. Tanpa flag ini skrip
                    hanya memeriksa keadaan dan mencetak langkah berikutnya.
  --backup-only     Hanya jalankan backup lalu berhenti.
  --skip-backup     Lewati backup (tidak disarankan; dipakai hanya jika backup
                    sudah dibuat dan diverifikasi terpisah).
  --output <path>   Lokasi berkas dump (default: backups/temenin-<waktu>.dump).
  --docker <name>   Ambil dump lewat \`docker exec\` pada container PostgreSQL lokal,
                    dengan asumsi container melayani database yang sama dengan
                    MIGRATION_DATABASE_URL/POSTGREST_DB_URI.
  --postgrest <url> URL PostgREST untuk verifikasi (default: POSTGREST_URL).
  --pg-dump <path>  Binary pg_dump (default: pg_dump dari PATH, atau PG_DUMP).
  --pg-restore <path> Binary pg_restore (default: pg_restore dari PATH, atau PG_RESTORE).

Kredensial dibaca dari MIGRATION_DATABASE_URL atau POSTGREST_DB_URI di .env.
Skrip tidak pernah mencetak URL database. Verifikasi dump hanya memastikan
pg_restore dapat membaca daftar entri, bukan uji restore penuh: lakukan restore
ke database sementara sebelum jendela perubahan produksi.`;

function info(message) {
  process.stdout.write(`${message}\n`);
}

function warn(message) {
  process.stderr.write(`WARNING: ${message}\n`);
}

export function parseArgs(argv) {
  const options = { yes: false, backupOnly: false, skipBackup: false, output: null, docker: null, postgrest: null, pgDump: null, pgRestore: null };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${argument} membutuhkan nilai`);
      index += 1;
      return value;
    };
    switch (argument) {
      case '--yes': options.yes = true; break;
      case '--backup-only': options.backupOnly = true; break;
      case '--skip-backup': options.skipBackup = true; break;
      case '--output': options.output = next(); break;
      case '--docker': options.docker = next(); break;
      case '--postgrest': options.postgrest = next(); break;
      case '--pg-dump': options.pgDump = next(); break;
      case '--pg-restore': options.pgRestore = next(); break;
      case '--help':
      case '-h': options.help = true; break;
      default: throw new Error(`Argumen tidak dikenal: ${argument}`);
    }
  }
  if (options.backupOnly && options.skipBackup) throw new Error('--backup-only tidak bisa digabung dengan --skip-backup');
  if (options.backupOnly) options.yes = true;
  return options;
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

export function databaseSettings(environment) {
  const value = environment.MIGRATION_DATABASE_URL || environment.POSTGREST_DB_URI;
  if (!value) throw new Error('Set MIGRATION_DATABASE_URL atau POSTGREST_DB_URI di .env');
  const url = new URL(parsePostgresUrl(value));
  return {
    raw: value,
    host: url.hostname,
    port: url.port || '5432',
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
  };
}

export function summarize(settings) {
  return `${settings.user}@${settings.host}:${settings.port}/${settings.database}`;
}

export function duplicateCustomers(rows) {
  return Array.isArray(rows) ? rows.filter((row) => Number(row?.active_orders) > 1) : [];
}

function timestamp() {
  return new Date().toISOString().replaceAll(':', '-').replace(/\.\d+Z$/, 'Z');
}

function run(command, args, options = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, { cwd: root, ...options });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.once('error', (error) => rejectPromise(new Error(`${command} gagal dijalankan: ${error.message}`)));
    child.once('close', (code) => resolvePromise({ code, stdout, stderr }));
    if (options.stdin) {
      options.stdin.on('error', () => {});
      options.stdin.pipe(child.stdin);
    }
  });
}

function dumpCommand(settings, options) {
  const args = [
    '--format=custom', '--no-owner', '--no-privileges',
    ...schemas.flatMap((schema) => ['--schema', schema]),
    '--dbname', settings.database, '--username', settings.user,
  ];
  const env = { ...process.env };
  if (settings.password) env.PGPASSWORD = settings.password;
  if (options.docker) {
    return {
      command: 'docker',
      args: ['exec', '-i', ...(settings.password ? ['-e', 'PGPASSWORD'] : []), options.docker, 'pg_dump', ...args],
      env,
    };
  }
  return {
    command: options.pgDump || process.env.PG_DUMP || 'pg_dump',
    args: [...args, '--host', settings.host, '--port', settings.port],
    env,
  };
}

async function backupDatabase(settings, options) {
  const outputPath = resolve(root, options.output || join('backups', `temenin-${timestamp()}.dump`));
  await mkdir(dirname(outputPath), { recursive: true });
  const { command, args, env } = dumpCommand(settings, options);
  info(`Backup: menjalankan ${command} ke ${outputPath}`);
  const child = spawn(command, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const file = createWriteStream(outputPath, { mode: 0o600 });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
  child.stdout.pipe(file);
  const result = await new Promise((resolvePromise, rejectPromise) => {
    child.once('error', rejectPromise);
    child.once('close', (code) => resolvePromise({ code }));
  });
  await new Promise((resolvePromise) => file.end(resolvePromise));
  if (result.code !== 0) {
    await unlink(outputPath).catch(() => {});
    const reason = stderr.trim().split('\n').at(-1) || `exit code ${result.code}`;
    throw new Error(`pg_dump gagal (${reason}). Pasang pg_dump/PostgreSQL client, atau gunakan --docker <container>.`);
  }
  const { size } = await stat(outputPath);
  if (!size) {
    await unlink(outputPath).catch(() => {});
    throw new Error('pg_dump menghasilkan berkas kosong');
  }
  const listed = await verifyDump(outputPath, options);
  if (!listed.entries) throw new Error(`Dump tidak bisa dibaca ulang oleh pg_restore (${listed.error || 'tidak ada entri'})`);
  info(`Backup: ${outputPath} (${(size / 1024 / 1024).toFixed(1)} MiB, ${listed.entries} entri terbaca oleh pg_restore)`);
  return outputPath;
}

async function verifyDump(outputPath, options) {
  const args = ['--list'];
  let command = options.pgRestore || process.env.PG_RESTORE || 'pg_restore';
  let fullArgs = [...args, outputPath];
  let stdin;
  if (options.docker) {
    command = 'docker';
    fullArgs = ['exec', '-i', options.docker, 'pg_restore', ...args];
    stdin = createReadStream(outputPath);
  }
  const result = await run(command, fullArgs, { stdin, stdio: ['pipe', 'pipe', 'pipe'] });
  if (result.code !== 0) return { entries: 0, error: result.stderr.trim().split('\n').at(-1) };
  const entries = result.stdout.split('\n').filter((line) => line && !line.startsWith(';')).length;
  return { entries };
}

async function withClient(settings, callback) {
  const client = new Client({ connectionString: settings.raw, application_name: 'temenin-apply-0022' });
  await client.connect();
  try {
    return await callback(client);
  } finally {
    await client.end();
  }
}

async function preflight(settings) {
  return withClient(settings, async (client) => {
    const { rows: [state] } = await client.query(`
      SELECT
        to_regclass('temenin_meta.schema_migrations') IS NOT NULL AS ledger_exists,
        EXISTS (
          SELECT 1 FROM pg_indexes
          WHERE schemaname = 'temenin_api' AND tablename = 'orders' AND indexname = $1
        ) AS index_exists
    `, [indexName]);
    let applied = false;
    if (state.ledger_exists) {
      const { rows } = await client.query('SELECT 1 FROM temenin_meta.schema_migrations WHERE name = $1', [migrationName]);
      applied = rows.length === 1;
    }
    const duplicateRows = applied ? [] : (await client.query(`
      SELECT customer_id, count(*)::integer AS active_orders
      FROM temenin_api.orders
      WHERE status NOT IN ('selesai', 'ditolak_admin', 'dibatalkan_customer')
      GROUP BY customer_id
      HAVING count(*) > 1
      ORDER BY active_orders DESC, customer_id
      LIMIT 20
    `)).rows;
    return { ...state, applied, duplicates: duplicateCustomers(duplicateRows) };
  });
}

async function verifyDatabase(settings) {
  return withClient(settings, async (client) => {
    const { rows: [state] } = await client.query(`
      SELECT
        EXISTS (
          SELECT 1 FROM pg_indexes
          WHERE schemaname = 'temenin_api' AND tablename = 'orders' AND indexname = $1
        ) AS index_exists,
        EXISTS (
          SELECT 1 FROM temenin_meta.schema_migrations WHERE name = $2
        ) AS migration_recorded,
        EXISTS (
          SELECT 1 FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'temenin_api'
            AND p.proname = 'lookup_admin_password'
            AND pg_get_function_identity_arguments(p.oid) = 'p_email text, p_source text'
        ) AS function_ready
    `, [indexName, migrationName]);
    return state;
  });
}

async function verifyPostgrest(url) {
  const base = url || process.env.POSTGREST_URL || 'http://127.0.0.1:3100';
  let parsed;
  try {
    parsed = new URL('/rpc/lookup_admin_password', base);
  } catch {
    throw new Error(`URL PostgREST tidak valid: ${base}`);
  }
  let response;
  try {
    response = await fetch(parsed, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_email: probeEmail, p_source: 'operator-probe' }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    return { ok: false, detail: `tidak dapat menghubungi ${parsed.origin}: ${error.message}` };
  }
  const payload = await response.json().catch(() => ({}));
  if (payload?.code === '42501') {
    return { ok: true, detail: 'fungsi dua argumen ditemukan (permission denied untuk peran anon, tidak ada baris tertulis)' };
  }
  if (payload?.code === 'PGRST202') {
    return { ok: false, detail: 'PostgREST belum memuat signature baru; jalankan NOTIFY pgrst, \'reload schema\' atau restart PostgREST' };
  }
  if (response.status === 404) {
    return { ok: false, detail: 'endpoint RPC tidak ditemukan; periksa PGRST_DB_SCHEMAS dan URL PostgREST' };
  }
  if (response.status === 401 || response.status === 403 || payload?.code === 'PGRST301') {
    return { ok: false, detail: `menunggu 42501 tetapi menerima ${response.status}; verifikasi manual dengan peran anon` };
  }
  return { ok: false, detail: `respons tak terduga ${response.status} ${payload?.code || ''}`.trim() };
}

function printDuplicates(duplicates) {
  warn('Ditemukan customer dengan lebih dari satu pesanan aktif:');
  for (const row of duplicates) warn(`  customer ${row.customer_id}: ${row.active_orders} pesanan`);
  warn('Migrasi dibatalkan. Putuskan bersama pemilik data pesanan mana yang dipertahankan,');
  warn('ubah sisanya ke status final lewat alur admin, lalu jalankan ulang skrip ini.');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    info(usage);
    return;
  }
  const environment = await readEnvironment();
  const settings = databaseSettings(environment);
  info(`Target database: ${summarize(settings)}`);

  if (!options.yes) {
    const state = await preflight(settings);
    info(`Migrasi ${migrationName}: ${state.applied ? 'sudah tercatat' : 'belum diterapkan'}`);
    info(`Indeks ${indexName}: ${state.index_exists ? 'ada' : 'belum ada'}`);
    if (state.duplicates.length) {
      printDuplicates(state.duplicates);
      process.exitCode = 2;
      return;
    }
    info('Tidak ada pesanan aktif duplikat.');
    info('Mode periksa: tidak ada perubahan. Jalankan ulang dengan --yes untuk backup, migrasi, dan verifikasi.');
    return;
  }

  let backupPath = null;
  if (!options.skipBackup) {
    backupPath = await backupDatabase(settings, options);
  } else {
    warn('Backup dilewati (--skip-backup). Pastikan backup terpisah sudah dibuat dan diuji restore.');
  }
  if (options.backupOnly) {
    info('Selesai: hanya backup.');
    return;
  }

  const before = await preflight(settings);
  if (before.duplicates.length) {
    printDuplicates(before.duplicates);
    process.exitCode = 2;
    return;
  }
  info(`Pesanan aktif duplikat: tidak ada. Indeks: ${before.index_exists ? 'ada' : 'belum ada'}.`);

  info('Migrasi: menjalankan node scripts/db.mjs migrate');
  const migration = await run(process.execPath, ['scripts/db.mjs', 'migrate'], { stdio: ['ignore', 'pipe', 'pipe'] });
  if (migration.stdout) process.stdout.write(migration.stdout);
  if (migration.code !== 0) {
    if (migration.stderr) process.stderr.write(migration.stderr);
    throw new Error(`Migrasi gagal (exit code ${migration.code}); transaksi migrasi sudah di-rollback`);
  }

  const after = await verifyDatabase(settings);
  const checks = [
    ['migrasi tercatat di temenin_meta.schema_migrations', after.migration_recorded],
    [`indeks ${indexName} ada`, after.index_exists],
    ['lookup_admin_password(p_email text, p_source text) ada', after.function_ready],
  ];
  for (const [label, passed] of checks) info(`${passed ? 'OK' : 'GAGAL'}: ${label}`);

  const postgrest = await verifyPostgrest(options.postgrest);
  info(`${postgrest.ok ? 'OK' : 'GAGAL'}: verifikasi PostgREST — ${postgrest.detail}`);

  if (checks.some(([, passed]) => !passed) || !postgrest.ok) {
    process.exitCode = 3;
    if (backupPath) info(`Backup tersimpan di ${backupPath}`);
    return;
  }
  info('Selesai: database siap untuk build aplikasi baru (langkah 3).');
  if (backupPath) info(`Backup: ${backupPath}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

export { usage, verifyPostgrest };
