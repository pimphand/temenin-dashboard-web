import { json, readJson, roleError, sameOrigin } from '../../../../../lib/http.js';
import { customerRequest } from '../../../../../lib/postgrest.js';
import { publishOrderChanged, publishOrderStatus } from '../../../../../lib/order-events.js';

export const prerender = false;

export async function POST(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);
  const id = context.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: 'invalid_input' }, 400);
  }
  const body = await readJson(context.request);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== 1 || typeof body.confirmed !== 'boolean') {
    return json({ error: 'invalid_input' }, 400);
  }

  try {
    const rows = await customerRequest(context.locals.customer.id, 'rpc/respond_order_start', {
      method: 'POST',
      body: { p_order_id: id, p_confirmed: body.confirmed },
    });
    const order = Array.isArray(rows) ? rows[0] : null;
    if (!order) return json({ error: 'data_unavailable' }, 503);
    if (body.confirmed) {
      publishOrderStatus({
        id: order.id,
        status: order.status,
        customerId: order.customer_id,
        partnerId: order.partner_id,
      });
    } else {
      publishOrderChanged({
        id: order.id,
        customerId: order.customer_id,
        partnerId: order.partner_id,
      });
    }
    return json({
      order: {
        id: order.id,
        status: order.status,
        start_requested_at: order.start_requested_at,
        started_at: order.started_at,
      },
    });
  } catch (error) {
    if (error?.code === 'PT403' && error.reason === 'customer_required') return json({ error: 'customer_required' }, 403);
    if (error?.code === 'PT404') return json({ error: 'order_not_found' }, 404);
    if (error?.code === 'PT409') return json({ error: 'order_start_not_requested' }, 409);
    if (error?.code === '22023') return json({ error: 'invalid_input' }, 400);
    return json({ error: 'data_unavailable' }, 503);
  }
}
