import { json } from './http.js';

export async function verifyTurnstile(request, action, env = process.env) {
  const secret = env.TURNSTILE_SECRET_KEY;
  const token = request.headers.get('x-turnstile-token');
  if (!secret) return { valid: false, unavailable: true };
  if (!token || token.length > 2048) return { valid: false, unavailable: false };
  let hostname;
  try {
    hostname = new URL(request.headers.get('origin')).hostname;
  } catch {
    return { valid: false, unavailable: false };
  }

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!response.ok) return { valid: false, unavailable: true };
    const result = await response.json();
    return {
      valid: result.success === true && result.action === action && result.hostname === hostname,
      unavailable: false,
    };
  } catch {
    return { valid: false, unavailable: true };
  }
}

export async function requireTurnstile(request, action) {
  const result = await verifyTurnstile(request, action);
  if (result.valid) return null;
  return json(
    { error: result.unavailable ? 'turnstile_unavailable' : 'turnstile_invalid' },
    result.unavailable ? 503 : 403,
  );
}
