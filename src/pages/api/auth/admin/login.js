import { createSession } from '../../../../lib/session.js';
import { DUMMY_ADMIN_PASSWORD_HASH, normalizeEmail, verifyAdminPassword } from '../../../../lib/security.js';
import { json, readJson, sameOrigin } from '../../../../lib/http.js';
import { rpc } from '../../../../lib/postgrest.js';
import { requireTurnstile } from '../../../../lib/turnstile.js';

export const prerender = false;

export async function POST(context) {
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);
  const body = await readJson(context.request);
  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || password.length < 1 || password.length > 128) return json({ error: 'invalid_input' }, 400);
  const turnstileDenied = await requireTurnstile(context.request, 'admin_login');
  if (turnstileDenied) return turnstileDenied;

  try {
    const source = context.clientAddress || 'unknown';
    const lookup = await rpc('lookup_admin_password', { p_email: email, p_source: source });
    if (!lookup?.allowed) return json({ error: 'rate_limited' }, 429);
    const account = lookup?.admin;
    const valid = await verifyAdminPassword(password, account?.password_hash || DUMMY_ADMIN_PASSWORD_HASH);
    if (!account || !valid) return json({ error: 'invalid_credentials' }, 401);
    await rpc('clear_admin_login_attempts', { p_email: email });
    const user = await createSession(context, 'admin', account);
    return json({ user: { id: user.id, email: user.email, name: user.name } });
  } catch {
    return json({ error: 'auth_unavailable' }, 503);
  }
}
