import { adminRpc } from '../../../../../lib/postgrest.js';
import { adminDataError, authorizeAdmin } from '../../../../../lib/admin-content.js';
import { json } from '../../../../../lib/http.js';
import { publishTalentApplicationChanged } from '../../../../../lib/order-events.js';

export const prerender = false;

export async function POST(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: 'invalid_input' }, 400);
  }

  try {
    await adminRpc(context.locals.admin.id, 'reject_talent_application', { p_id: id });
    publishTalentApplicationChanged(id);
    return json({ rejected: true });
  } catch (error) {
    if (error?.code === 'PT404') return json({ error: 'application_not_found' }, 404);
    if (error?.code === 'PT409') return json({ error: 'application_already_approved' }, 409);
    return adminDataError(error);
  }
}
