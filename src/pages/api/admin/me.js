import { getOwnAccount } from '../../../lib/postgrest.js';
import { json, roleError } from '../../../lib/http.js';

export const prerender = false;

export async function GET(context) {
  const denied = roleError(context, 'admin');
  if (denied) return denied;
  try {
    const user = await getOwnAccount('admin', context.locals.admin.id);
    return user ? json({ user }) : json({ error: 'not_found' }, 404);
  } catch {
    return json({ error: 'data_unavailable' }, 503);
  }
}
