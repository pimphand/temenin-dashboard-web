import { json, originSummary, readJson, sameOrigin } from '../../../../lib/http.js';
import { normalizeEmail, verifyOtp } from '../../../../lib/auth.js';

export const prerender = false;

export async function POST(context) {
  if (!sameOrigin(context.request)) {
    console.error(`[customer-auth] OTP verify rejected (origin_mismatch; ${originSummary(context.request)})`);
    return json({ error: 'forbidden' }, 403);
  }
  const body = await readJson(context.request);
  const email = normalizeEmail(body?.email);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!email || !/^\d{6}$/.test(code)) return json({ error: 'invalid_input' }, 400);

  try {
    const user = await verifyOtp(context, 'customer', email, code);
    return user ? json({ user }) : json({ error: 'invalid_or_expired_code' }, 401);
  } catch {
    return json({ error: 'auth_unavailable' }, 503);
  }
}
