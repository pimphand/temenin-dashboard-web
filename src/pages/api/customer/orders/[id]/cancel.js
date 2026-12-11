import { json, roleError, sameOrigin } from '../../../../../lib/http.js';
import { customerRequest } from '../../../../../lib/postgrest.js';

export const prerender = false;

export async function POST(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);
  const id = context.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: 'invalid_input' }, 400);
  }
  try {
    const orders = await customerRequest(context.locals.customer.id, 'orders', {
      method: 'PATCH',
      query: { id: 'eq.' + id, select: 'id,status' },
      body: { status: 'dibatalkan_customer' },
    });
    return orders.length ? json({ order: orders[0] }) : json({ error: 'order_not_cancellable' }, 409);
  } catch (error) {
    if (error?.code === 'PT409' && error.reason === 'order_status_locked') {
      return json({ error: 'order_not_cancellable' }, 409);
    }
    return json({ error: 'data_unavailable' }, 503);
  }
}
