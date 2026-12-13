import { adminRpc } from '../../../../../lib/postgrest.js';
import { adminDataError, authorizeAdmin } from '../../../../../lib/admin-content.js';
import { json } from '../../../../../lib/http.js';
import { sendTalentApprovalEmail } from '../../../../../lib/email.js';
import { deleteTalentApplicationKtp } from '../../../../../lib/talent-application-files.js';
import { publishTalentApplicationChanged } from '../../../../../lib/order-events.js';

export const prerender = false;

export async function POST(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: 'invalid_input' }, 400);
  }

  let application;
  try {
    application = await adminRpc(context.locals.admin.id, 'approve_talent_application', { p_id: id });
  } catch (error) {
    if (error?.code === 'PT404') return json({ error: 'application_not_found' }, 404);
    if (error?.code === 'PT409') return json({ error: 'customer_already_linked' }, 409);
    return adminDataError(error);
  }
  if (!application?.email || !application.partner_id) return json({ error: 'data_unavailable' }, 503);
  publishTalentApplicationChanged(id);

  let ktpDeleted = !application.ktp_storage_key;
  if (application.ktp_storage_key) {
    try {
      await deleteTalentApplicationKtp(id, application.ktp_storage_key);
      ktpDeleted = await adminRpc(context.locals.admin.id, 'clear_talent_application_ktp', {
        p_id: id,
        p_storage_key: application.ktp_storage_key,
      }) === true;
    } catch {
      console.error('[talent-application] approved KTP cleanup failed');
    }
  }

  let emailSent = application.email_sent;
  if (!emailSent) {
    try {
      await sendTalentApprovalEmail(application.email, application.full_name);
      await adminRpc(context.locals.admin.id, 'mark_talent_application_email_sent', { p_id: id });
      emailSent = true;
    } catch {
      emailSent = false;
    }
  }
  return json({ approved: true, emailSent, ktpDeleted, partnerId: application.partner_id });
}
