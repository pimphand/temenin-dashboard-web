import { json, originSummary, readJson, sameOrigin } from '../../../../lib/http.js';
import { customerLoginExists, normalizeEmail, registrationName, requestOtp } from '../../../../lib/auth.js';
import { requireTurnstile } from '../../../../lib/turnstile.js';

export const prerender = false;

function failureCategory(error) {
  const message = error instanceof Error ? error.message : '';
  if (message.startsWith('OTP_PEPPER must')) return 'config_otp_pepper';
  if (message.startsWith('POSTGREST_JWT_SECRET must')) return 'config_postgrest_jwt_secret';
  if (message === 'POSTGREST_URL is not configured' || message.startsWith('POSTGREST_URL must')) return 'config_postgrest_url';
  if (message === 'SMTP_URL and EMAIL_FROM must be configured' || message.startsWith('SMTP_URL must')) return 'config_email';
  if (message.startsWith('Configuration value must')) return 'config_otp_limits';

  const postgrestStatus = /^PostgREST RPC failed \((\d{3})\)$/.exec(message);
  if (postgrestStatus) return `postgrest_http_${postgrestStatus[1]}`;
  const code = typeof error?.code === 'string' ? error.code : error?.cause?.code;
  if (typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code)) return `transport_${code.toLowerCase()}`;
  return 'unknown';
}

export async function POST(context) {
  if (!sameOrigin(context.request)) {
    console.error(`[customer-auth] OTP request rejected (origin_mismatch; ${originSummary(context.request)})`);
    return json({ error: 'forbidden' }, 403);
  }
  const body = await readJson(context.request);
  const email = normalizeEmail(body?.email);
  const name = body?.name === undefined || body.name === '' ? null : registrationName(body.name);
  if (!email || (body?.name !== undefined && body.name !== null && body.name !== '' && !name)) {
    return json({ error: 'invalid_input' }, 400);
  }
  if (name) {
    const turnstileDenied = await requireTurnstile(context.request, 'customer_register');
    if (turnstileDenied) return turnstileDenied;
  }

  try {
    if (!name && !(await customerLoginExists(email))) {
      return json({ error: 'customer_not_registered' }, 404);
    }
    const { development } = await requestOtp('customer', email, name);
    return json({
      message: development
        ? 'Mode pengembangan: gunakan kode OTP 123456. Email tidak dikirim.'
        : 'Permintaan kode OTP diterima. Periksa kotak masuk email Anda.',
    }, 202);
  } catch (error) {
    console.error(`[customer-auth] OTP request failed (${failureCategory(error)})`);
    return json({ error: 'auth_unavailable' }, 503);
  }
}
