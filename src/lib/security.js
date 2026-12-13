import { createHash, createHmac, randomInt, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function isProduction(env = process.env) {
  return env.IS_PRODUCTION !== 'false';
}

export function generateOtp(env = process.env) {
  return isProduction(env) ? String(randomInt(0, 1_000_000)).padStart(6, '0') : '123456';
}

export function hashOtp(role, email, code, pepper) {
  return createHmac('sha256', pepper).update(`${role}\0${email}\0${code}`).digest('hex');
}

export function newSessionToken() {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function positiveInteger(value, fallback, min, max) {
  const parsed = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Configuration value must be an integer from ${min} to ${max}`);
  }
  return parsed;
}

export function otpLimits(env = process.env) {
  return {
    ttl: positiveInteger(env.OTP_TTL_SECONDS, 300, 60, 900),
    resend: 60,
    attempts: positiveInteger(env.OTP_MAX_ATTEMPTS, 5, 1, 20),
    perHour: Math.min(5, positiveInteger(env.OTP_MAX_PER_HOUR, 5, 1, 20)),
  };
}

export function sessionTtl(env = process.env) {
  return positiveInteger(env.SESSION_TTL_SECONDS, 604800, 300, 2592000);
}

export function requireSecret(name, env = process.env) {
  const value = env[name];
  if (typeof value !== 'string' || Buffer.byteLength(value) < 32) {
    throw new Error(`${name} must contain at least 32 bytes`);
  }
  return value;
}

export function signPostgrestJwt(role, subject, secret, now = Date.now()) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({ role, ...(subject ? { sub: subject } : {}), iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 300 });
  const input = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(input).digest('base64url');
  return `${input}.${signature}`;
}

const ADMIN_PASSWORD_HASH_PATTERN = /^\$scrypt\$16384\$8\$1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/;
const ADMIN_PASSWORD_PREFIX = '$scrypt$16384$8$1$';
const DUMMY_ADMIN_PASSWORD_HASH = ADMIN_PASSWORD_PREFIX + Buffer.alloc(16).toString('base64url') + '$' + Buffer.alloc(64).toString('base64url');

async function deriveAdminPassword(password, salt) {
  return scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

export async function hashAdminPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new Error('Admin password must be between 12 and 128 characters');
  }
  const salt = randomBytes(16);
  const derived = await deriveAdminPassword(password, salt);
  return ADMIN_PASSWORD_PREFIX + salt.toString('base64url') + '$' + derived.toString('base64url');
}

export async function verifyAdminPassword(password, encoded = DUMMY_ADMIN_PASSWORD_HASH) {
  if (typeof password !== 'string') return false;
  const match = ADMIN_PASSWORD_HASH_PATTERN.exec(typeof encoded === 'string' ? encoded : '');
  const salt = match ? Buffer.from(match[1], 'base64url') : Buffer.alloc(16);
  const expected = match ? Buffer.from(match[2], 'base64url') : Buffer.alloc(64);
  const derived = await deriveAdminPassword(password, salt);
  return Boolean(match && salt.length === 16 && expected.length === 64 && timingSafeEqual(derived, expected));
}

export { DUMMY_ADMIN_PASSWORD_HASH };
