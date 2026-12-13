import { ensureEmailConfiguration, sendOtpEmail } from './email.js';
import { otpLimits, generateOtp, hashOtp, isProduction, normalizeEmail, requireSecret } from './security.js';
import { createSession } from './session.js';
import { rpc } from './postgrest.js';

export async function requestOtp(role, email, name) {
  const production = isProduction();
  if (production) ensureEmailConfiguration();
  const code = generateOtp();
  const pepper = requireSecret('OTP_PEPPER');
  const limits = otpLimits();
  const result = await rpc('request_otp', {
    p_role: role,
    p_email: email,
    p_name: name || null,
    p_code_hash: hashOtp(role, email, code, pepper),
    p_ttl_seconds: limits.ttl,
    p_resend_seconds: limits.resend,
    p_max_attempts: limits.attempts,
    p_max_per_hour: limits.perHour,
  });
  if (production && result?.sent && result.challenge_id) {
    try {
      await sendOtpEmail(email, code, role, limits.ttl);
    } catch (error) {
      await rpc('cancel_otp', { p_challenge_id: result.challenge_id }).catch(() => {});
      throw error;
    }
  }
  return { development: !production };
}

export async function verifyOtp(context, role, email, code) {
  const result = await rpc('verify_otp', {
    p_role: role,
    p_email: email,
    p_code_hash: hashOtp(role, email, code, requireSecret('OTP_PEPPER')),
  });
  if (!result?.ok) return null;
  const principal = await createSession(context, role, result);
  return { id: principal.id, email: principal.email, name: principal.name };
}

export function registrationName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 120 ? name : null;
}

export { normalizeEmail };
