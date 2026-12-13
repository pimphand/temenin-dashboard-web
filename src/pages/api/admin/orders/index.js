import { adminDataError, authorizeAdmin } from '../../../../lib/admin-content.js';
import { json } from '../../../../lib/http.js';
import { adminRequest } from '../../../../lib/postgrest.js';

export const prerender = false;

export async function GET(context) {
  const denied = authorizeAdmin(context);
  if (denied) return denied;
  try {
    const orders = await adminRequest(context.locals.admin.id, 'admin_production_order_details', {
      query: {
        select: 'id,service_date,start_time,duration_hours,meeting_place,note,service_request,status,customer_name,partner_name,created_at,start_requested_at,started_at',
        order: 'created_at.desc', limit: '500',
      },
    });
    return json({ orders });
  } catch (error) {
    return adminDataError(error);
  }
}
