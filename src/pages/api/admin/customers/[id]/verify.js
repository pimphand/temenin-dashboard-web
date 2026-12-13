import { adminDataError, authorizeAdmin } from '../../../../../lib/admin-content.js';
import { json } from '../../../../../lib/http.js';
import { adminRpc } from '../../../../../lib/postgrest.js';

export const prerender = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id || '';
  if (!UUID.test(id)) return json({ error: 'not_found' }, 404);
  try {
    await adminRpc(context.locals.admin.id, 'verify_customer_profile', { p_customer_id: id });
    return json({ verified: true });
  } catch (error) {
    if (error?.code === 'PT409') return json({ error: 'customer_profile_incomplete' }, 409);
    if (error?.code === 'PT404') return json({ error: 'not_found' }, 404);
    return adminDataError(error);
  }
}
