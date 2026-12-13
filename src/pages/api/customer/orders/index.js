import { json, readJson, roleError, sameOrigin } from '../../../../lib/http.js';
import { customerRequest, getCustomerOrderEligibility } from '../../../../lib/postgrest.js';
import { publishNewOrder } from '../../../../lib/order-events.js';

export const prerender = false;

export async function GET(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  try {
    const orders = await customerRequest(context.locals.customer.id, 'customer_orders', {
      query: {
        select: 'id,service_request,service_date,start_time,duration_hours,meeting_place,note,status,created_at,partner_name,start_requested_at,started_at',
        order: 'created_at.desc', limit: '100',
      },
    });
    if (!Array.isArray(orders)) return json({ error: 'data_unavailable' }, 503);
    return json({ orders });
  } catch {
    return json({ error: 'data_unavailable' }, 503);
  }
}

function orderPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const serviceRequest = typeof body.service_request === 'string' ? body.service_request.trim() : '';
  const serviceDate = body.service_date;
  const serviceTime = body.start_time;
  const meetingPlace = typeof body.meeting_place === 'string' ? body.meeting_place.trim() : '';
  const note = body.note === undefined ? '' : typeof body.note === 'string' ? body.note.trim() : null;
  const date = typeof serviceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(serviceDate)
    ? new Date(`${serviceDate}T00:00:00.000Z`)
    : null;
  if (!Number.isInteger(body.partner_id) || body.partner_id < 1
    || !serviceRequest || serviceRequest.length > 500
    || !date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== serviceDate
    || typeof serviceTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(serviceTime)
    || !Number.isInteger(body.duration_hours) || body.duration_hours < 1 || body.duration_hours > 24
    || !meetingPlace || meetingPlace.length > 500
    || note === null || note.length > 2000) return null;
  return {
    partner_id: body.partner_id,
    service_request: serviceRequest,
    service_date: serviceDate,
    start_time: serviceTime,
    duration_hours: body.duration_hours,
    meeting_place: meetingPlace,
    note,
  };
}

export async function POST(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);
  const order = orderPayload(await readJson(context.request));
  if (!order) return json({ error: 'invalid_input' }, 400);

  try {
    const eligibility = await getCustomerOrderEligibility(context.locals.customer.id);
    if (!eligibility.profileComplete) return json({ error: 'customer_profile_incomplete' }, 403);
    if (!eligibility.verified) return json({ error: 'customer_profile_unverified' }, 403);

    const rows = await customerRequest(context.locals.customer.id, 'rpc/create_customer_order', {
      method: 'POST',
      body: {
        p_partner_id: order.partner_id,
        p_service_request: order.service_request,
        p_service_date: order.service_date,
        p_start_time: order.start_time,
        p_duration_hours: order.duration_hours,
        p_meeting_place: order.meeting_place,
        p_note: order.note,
      },
    });
    const createdOrder = Array.isArray(rows) ? rows[0] : null;
    if (createdOrder) publishNewOrder(order.partner_id);
    return createdOrder ? json({ order: createdOrder }, 201) : json({ error: 'data_unavailable' }, 503);
  } catch (error) {
    const code = error?.code ?? error?.cause?.code;
    console.error(`[customer-order] create failed (${typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code) ? code : 'unknown'})`);
    if (error?.code === 'PT403' && error.reason === 'talent_cannot_order') return json({ error: 'talent_cannot_order' }, 403);
    if (error?.code === 'PT403' && error.reason === 'customer_profile_unverified') return json({ error: 'customer_profile_unverified' }, 403);
    if (error?.code === 'PT409' && error.reason === 'schedule_conflict') return json({ error: 'schedule_conflict' }, 409);
    if (error?.code === 'PT409' || error?.code === '23505') return json({ error: 'order_pending' }, 409);
    if (error?.code === 'PT404' || error?.code === '23503') return json({ error: 'partner_unavailable' }, 409);
    if (['22007', '22008', '22023', '22P02', '23514'].includes(error?.code)) return json({ error: 'invalid_input' }, 400);
    return json({ error: 'data_unavailable' }, 503);
  }
}
