import { getOwnAccount } from '../../../lib/postgrest.js';
import { json, roleError } from '../../../lib/http.js';

export const prerender = false;

export async function GET(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  try {
    const user = await getOwnAccount('customer', context.locals.customer.id);
    return user ? json({ user }) : json({ error: 'not_found' }, 404);
  } catch {
    return json({ error: 'data_unavailable' }, 503);
  }
}
