import { customerRequest, getOwnAccount } from '../../../lib/postgrest.js';
import { json, readJson, roleError, sameOrigin } from '../../../lib/http.js';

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

export async function PATCH(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);
  const body = await readJson(context.request);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== 1 || typeof body.name !== 'string') {
    return json({ error: 'invalid_input' }, 400);
  }
  const name = body.name.trim();
  if (name.length < 1 || name.length > 120) return json({ error: 'invalid_input' }, 400);

  try {
    const users = await customerRequest(context.locals.customer.id, 'customers', {
      method: 'PATCH',
      query: { id: 'eq.' + context.locals.customer.id, select: 'id,email,name' },
      body: { name },
    });
    return users.length ? json({ user: users[0] }) : json({ error: 'not_found' }, 404);
  } catch {
    return json({ error: 'data_unavailable' }, 503);
  }
}
