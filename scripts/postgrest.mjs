import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvFile, parsePostgresUrl } from './db.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function readEnvironment() {
  let fileValues = {};
  try {
    fileValues = parseEnvFile(await readFile(join(root, '.env'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { ...fileValues, ...process.env };
}

const environment = await readEnvironment();
if (!environment.POSTGREST_DB_URI) throw new Error('Set POSTGREST_DB_URI in .env');
if (!environment.POSTGREST_JWT_SECRET || environment.POSTGREST_JWT_SECRET.length < 32) {
  throw new Error('Set POSTGREST_JWT_SECRET with at least 32 bytes in .env');
}

const host = environment.POSTGREST_HOST || '127.0.0.1';
const port = environment.POSTGREST_PORT || '3100';

const child = spawn('postgrest', [], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    PGRST_DB_URI: parsePostgresUrl(environment.POSTGREST_DB_URI),
    PGRST_DB_SCHEMAS: 'temenin_api',
    PGRST_DB_ANON_ROLE: 'temenin_anon',
    PGRST_JWT_SECRET: environment.POSTGREST_JWT_SECRET,
    PGRST_SERVER_HOST: host,
    PGRST_SERVER_PORT: port,
  },
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}

child.on('error', (error) => {
  if (error.code === 'ENOENT') {
    process.stderr.write('postgrest is not installed; install it with `brew install postgrest`.\n');
    process.exitCode = 1;
    return;
  }
  throw error;
});

child.on('exit', (code) => {
  process.exitCode = code ?? 0;
});
