import { json, roleError, sameOrigin } from '../../../../../lib/http.js';
import { customerRequest } from '../../../../../lib/postgrest.js';
import { publishOrderStatus } from '../../../../../lib/order-events.js';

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
      query: { id: 'eq.' + id, status: 'eq.menunggu_admin', select: 'id,status,partner_id' },
      body: { status: 'dibatalkan_customer' },
    });
    if (!orders.length) return json({ error: 'order_not_cancellable' }, 409);
    publishOrderStatus({ id: orders[0].id, status: orders[0].status, customerId: context.locals.customer.id, partnerId: orders[0].partner_id });
    return json({ order: orders[0] });
  } catch (error) {
    if (error?.code === 'PT409' && error.reason === 'order_status_locked') {
      return json({ error: 'order_not_cancellable' }, 409);
    }
    return json({ error: 'data_unavailable' }, 503);
  }
}
