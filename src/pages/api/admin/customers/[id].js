import { adminDataError, authorizeAdmin } from '../../../../lib/admin-content.js';
import { json } from '../../../../lib/http.js';
import { adminRpc } from '../../../../lib/postgrest.js';
import {
  customerProfilePayload,
  deleteCustomerProfileFiles,
  readCustomerProfileSubmission,
  saveCustomerProfileFiles,
  TalentApplicationUploadError,
} from '../../../../lib/talent-application-files.js';

export const prerender = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id || '';
  if (!UUID.test(id)) return json({ error: 'invalid_input' }, 400);

  let submission;
  try {
    submission = await readCustomerProfileSubmission(context.request);
  } catch (error) {
    if (error instanceof TalentApplicationUploadError) return json({ error: error.code }, error.status);
    return json({ error: 'invalid_input' }, 400);
  }
  const profile = submission && customerProfilePayload(submission.body);
  if (!profile) return json({ error: 'invalid_input' }, 400);

  let files;
  try {
    files = await saveCustomerProfileFiles(id, submission.ktp, submission.photos);
  } catch (error) {
    if (error instanceof TalentApplicationUploadError) return json({ error: error.code }, error.status);
    return json({ error: 'upload_unavailable' }, 503);
  }

  try {
    const result = await adminRpc(context.locals.admin.id, 'admin_update_customer', {
      p_customer_id: id,
      p_name: profile.name,
      p_full_address: profile.full_address,
      p_postal_code: profile.postal_code,
      p_province: profile.province,
      p_city: profile.city,
      p_district: profile.district,
      p_village: profile.village,
      p_replace_ktp: Boolean(files?.ktpStorageKey),
      p_ktp_storage_key: files?.ktpStorageKey ?? null,
      p_ktp_mime: files?.ktpMime ?? null,
      p_replace_photos: Boolean(files?.photoStorageKeys.length),
      p_photo_storage_keys: files?.photoStorageKeys.length ? files.photoStorageKeys : null,
    });
    if (!result) return json({ error: 'data_unavailable' }, 503);
    await deleteCustomerProfileFiles(
      id,
      files?.ktpStorageKey ? result.old_ktp_storage_key : null,
      files?.photoStorageKeys.length ? result.old_photo_storage_keys : [],
    ).catch(() => {});
    return json({ updated: true });
  } catch (error) {
    // shortcut: ambiguous PostgREST failures may follow a committed write, so only discard files on known rollbacks.
    if (files && ['PT404', '22023', '23514', 'PT403'].includes(error?.code)) {
      await deleteCustomerProfileFiles(id, files.ktpStorageKey, files.photoStorageKeys).catch(() => {});
    }
    if (error?.code === 'PT404') return json({ error: 'not_found' }, 404);
    if (error?.code === 'PT403') return json({ error: 'ktp_locked' }, 403);
    return adminDataError(error);
  }
}

export async function DELETE(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id || '';
  if (!UUID.test(id)) return json({ error: 'invalid_input' }, 400);
  try {
    await adminRpc(context.locals.admin.id, 'soft_delete_customer', { p_customer_id: id });
    return json({ deleted: true });
  } catch (error) {
    if (error?.code === 'PT404') return json({ error: 'not_found' }, 404);
    return adminDataError(error);
  }
}
