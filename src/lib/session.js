import { hashSessionToken, newSessionToken, sessionTtl } from './security.js';
import { rpc } from './postgrest.js';

const COOKIE = {
  customer: 'temenin_customer_session',
  admin: 'temenin_admin_session',
};

export async function readSessionToken(role, token) {
  if (!COOKIE[role] || !token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return rpc('lookup_session', { p_role: role, p_token_hash: hashSessionToken(token) });
}

export async function readSession(context, role) {
  const token = context.cookies.get(COOKIE[role])?.value;
  return readSessionToken(role, token);
}

export async function createSession(context, role, principal) {
  const token = newSessionToken();
  const ttl = sessionTtl();
  const result = await rpc('create_session', {
    p_role: role,
    p_user_id: principal.id,
    p_token_hash: hashSessionToken(token),
    p_ttl_seconds: ttl,
  });
  if (!result?.ok) throw new Error('Could not create session');
  context.cookies.set(COOKIE[role], token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: ttl,
  });
  return principal;
}

export async function destroySession(context, role) {
  const token = context.cookies.get(COOKIE[role])?.value;
  try {
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
      await rpc('revoke_session', { p_role: role, p_token_hash: hashSessionToken(token) });
    }
  } finally {
    context.cookies.delete(COOKIE[role], {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
    });
  }
}

export function cookieName(role) {
  return COOKIE[role];
}
