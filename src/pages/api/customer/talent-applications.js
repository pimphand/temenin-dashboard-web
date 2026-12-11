import { randomUUID } from 'node:crypto';
import { json, roleError, sameOrigin } from '../../../lib/http.js';
import { customerRequest } from '../../../lib/postgrest.js';
import {
  discardTalentApplicationFiles,
  readTalentApplicationSubmission,
  saveTalentApplicationFiles,
  TalentApplicationUploadError,
  talentApplicationPayload,
} from '../../../lib/talent-application-files.js';

export const prerender = false;

async function reconcileSubmission(customerId, id) {
  const rows = await customerRequest(customerId, 'own_talent_applications', {
    query: { id: 'eq.' + id, select: 'id,status', limit: '1' },
  });
  if (!Array.isArray(rows)) throw new Error('Invalid application lookup response');
  if (rows.length) return true;
  await discardTalentApplicationFiles(id);
  return false;
}

export async function POST(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);

  let submission;
  try {
    submission = await readTalentApplicationSubmission(context.request);
  } catch (error) {
    if (error instanceof TalentApplicationUploadError) return json({ error: error.code }, error.status);
    return json({ error: 'invalid_input' }, 400);
  }
  const application = submission && talentApplicationPayload(submission.body);
  if (!application) return json({ error: 'invalid_input' }, 400);

  const id = randomUUID();
  let files;
  try {
    files = await saveTalentApplicationFiles(id, submission.ktp, submission.photos);
  } catch (error) {
    if (error instanceof TalentApplicationUploadError) return json({ error: error.code }, error.status);
    return json({ error: 'upload_unavailable' }, 503);
  }

  try {
    const result = await customerRequest(context.locals.customer.id, 'rpc/submit_talent_application', {
      method: 'POST',
      body: {
        p_id: id,
        p_full_name: application.full_name,
        p_phone: application.phone,
        p_height_cm: application.height_cm,
        p_weight_kg: application.weight_kg,
        p_age: application.age,
        p_hobbies: application.hobbies,
        p_ktp_storage_key: files.ktpStorageKey,
        p_ktp_mime: files.ktpMime,
        p_photo_storage_keys: files.photoStorageKeys,
      },
    });
    if (!result) {
      try {
        if (await reconcileSubmission(context.locals.customer.id, id)) return json({ status: 'pending' }, 201);
      } catch {}
      return json({ error: 'data_unavailable' }, 503);
    }
    return json({ status: 'pending' }, 201);
  } catch (error) {
    if (['23505', '22023', '23514'].includes(error?.code)) {
      await discardTalentApplicationFiles(id).catch(() => {});
      if (error.code === '23505') return json({ error: 'application_exists' }, 409);
      return json({ error: 'invalid_input' }, 400);
    }
    try {
      if (await reconcileSubmission(context.locals.customer.id, id)) return json({ status: 'pending' }, 201);
    } catch {}
    return json({ error: 'data_unavailable' }, 503);
  }
}
