import { customerRequest } from '../../../lib/postgrest.js';
import { json, roleError, sameOrigin } from '../../../lib/http.js';
import {
  customerProfilePayload,
  deleteCustomerProfileFiles,
  readCustomerProfileSubmission,
  saveCustomerProfileFiles,
  TalentApplicationUploadError,
} from '../../../lib/talent-application-files.js';

export const prerender = false;

export async function GET(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  try {
    const rows = await customerRequest(context.locals.customer.id, 'own_customer_profile', {
      query: {
        select: 'name,full_address,postal_code,province,city,district,village,has_ktp,photo_count,profile_complete,verified,verified_at',
        limit: '1',
      },
    });
    if (!Array.isArray(rows)) return json({ error: 'data_unavailable' }, 503);
    return json({ profile: rows[0] || null });
  } catch {
    return json({ error: 'data_unavailable' }, 503);
  }
}

export async function POST(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);

  let submission;
  try {
    submission = await readCustomerProfileSubmission(context.request);
  } catch (error) {
    if (error instanceof TalentApplicationUploadError) return json({ error: error.code }, error.status);
    return json({ error: 'invalid_input' }, 400);
  }
  const profile = submission && customerProfilePayload(submission.body);
  if (!profile) return json({ error: 'invalid_input' }, 400);

  const customerId = context.locals.customer.id;
  if (submission.ktp) {
    try {
      const rows = await customerRequest(customerId, 'own_customer_profile', {
        query: { select: 'verified', limit: '1' },
      });
      if (!Array.isArray(rows)) return json({ error: 'data_unavailable' }, 503);
      if (rows[0]?.verified) return json({ error: 'ktp_locked' }, 403);
    } catch {
      return json({ error: 'data_unavailable' }, 503);
    }
  }

  let files;
  try {
    files = await saveCustomerProfileFiles(customerId, submission.ktp, submission.photos);
  } catch (error) {
    if (error instanceof TalentApplicationUploadError) return json({ error: error.code }, error.status);
    return json({ error: 'upload_unavailable' }, 503);
  }

  try {
    const result = await customerRequest(customerId, 'rpc/submit_customer_profile', {
      method: 'POST',
      body: {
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
      },
    });
    if (!result) return json({ error: 'data_unavailable' }, 503);
    await deleteCustomerProfileFiles(
      customerId,
      files?.ktpStorageKey ? result.old_ktp_storage_key : null,
      files?.photoStorageKeys.length ? result.old_photo_storage_keys : [],
    ).catch(() => {});
    return json({ saved: true });
  } catch (error) {
    if (files && ['22023', '23514', 'PT403'].includes(error?.code)) {
      await deleteCustomerProfileFiles(customerId, files.ktpStorageKey, files.photoStorageKeys).catch(() => {});
    }
    if (error?.code === 'PT403') return json({ error: 'ktp_locked' }, 403);
    if (['22023', '23514'].includes(error?.code)) return json({ error: 'invalid_input' }, 400);
    if (error?.code === '42501') return json({ error: 'forbidden' }, 403);
    return json({ error: 'data_unavailable' }, 503);
  }
}
