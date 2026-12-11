import { destroySession } from '../../../../lib/session.js';
import { json, sameOrigin } from '../../../../lib/http.js';

export const prerender = false;

export async function POST(context) {
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);
  try {
    await destroySession(context, 'customer');
    return json({ ok: true });
  } catch {
    return json({ error: 'auth_unavailable' }, 503);
  }
}
