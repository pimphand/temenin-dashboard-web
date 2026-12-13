import { authorizeAdmin } from '../../../lib/admin-content.js';
import { json, readJson } from '../../../lib/http.js';
import { searchPostalCode } from '../../../lib/postal-code.js';

export const prerender = false;

export async function POST(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const body = await readJson(context.request);
  const postalCode = typeof body?.postal_code === 'string' ? body.postal_code.trim() : '';
  if (!/^\d{5}$/.test(postalCode)) return json({ error: 'invalid_input' }, 400);
  try {
    return json({ locations: await searchPostalCode(postalCode) });
  } catch (error) {
    const cause = error?.cause?.code;
    const reason = typeof cause === 'string' && /^[A-Z0-9_]{1,32}$/.test(cause)
      ? cause
      : error?.message === 'POSTAL_CODE_API_URL is not configured'
        ? 'missing_configuration'
        : 'provider_error';
    console.error(`[postal-code] lookup failed (${reason})`);
    return json({ error: 'postal_code_unavailable' }, 503);
  }
}
