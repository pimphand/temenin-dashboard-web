import { adminDataError, authorizeAdmin, validOrderStatus } from '../../../../lib/admin-content.js';
import { json, readJson } from '../../../../lib/http.js';
import { adminRequest } from '../../../../lib/postgrest.js';
import { publishOrderStatus } from '../../../../lib/order-events.js';

export const prerender = false;

export async function PATCH(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id;
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return json({ error: 'invalid_input' }, 400);
  const body = await readJson(context.request);
  if (!validOrderStatus(body?.status)) return json({ error: 'invalid_input' }, 400);
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_production_orders', {
      method: 'PATCH', query: { id: 'eq.' + id, select: 'id,status,customer_id,partner_id' }, body: { status: body.status },
    });
    if (!rows.length) return json({ error: 'not_found' }, 404);
    const order = rows[0];
    publishOrderStatus({ id: order.id, status: order.status, customerId: order.customer_id, partnerId: order.partner_id });
    return json({ order: { id: order.id, status: order.status } });
  } catch (error) {
    if (error?.code === 'PT409' && error.reason === 'order_status_locked') {
      return json({ error: 'status_locked' }, 409);
    }
    return adminDataError(error);
  }
}
