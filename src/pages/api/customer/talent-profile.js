import { customerRequest } from '../../../lib/postgrest.js';
import { json, roleError, sameOrigin } from '../../../lib/http.js';
import { discardPartnerImage, PartnerImageError, readPartnerSubmission, savePartnerImage } from '../../../lib/partner-image.js';

export const prerender = false;

function profilePayload(body) {
  const fields = ['name', 'city', 'hourly_price', 'height_cm', 'weight_kg', 'hobbies'];
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== fields.length || fields.some((field) => !Object.hasOwn(body, field))) return null;

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const city = typeof body.city === 'string' ? body.city.trim() : '';
  const hourly_price = body.hourly_price;
  const height_cm = body.height_cm;
  const weight_kg = body.weight_kg;
  if (!name || name.length > 120 || !city || city.length > 120
    || !Number.isInteger(hourly_price) || hourly_price < 50000 || hourly_price > 2147483647
    || (height_cm !== null && (!Number.isInteger(height_cm) || height_cm < 100 || height_cm > 250))
    || (weight_kg !== null && (!Number.isInteger(weight_kg) || weight_kg < 25 || weight_kg > 300))
    || !Array.isArray(body.hobbies) || body.hobbies.length > 12
    || body.hobbies.some((hobby) => typeof hobby !== 'string' || hobby.trim().length > 80)) return null;

  const hobbies = [...new Set(body.hobbies.map((hobby) => hobby.trim()).filter(Boolean))];
  return { name, city, hourly_price, height_cm, weight_kg, hobbies };
}

export async function PATCH(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);

  let submission;
  try {
    submission = await readPartnerSubmission(context.request);
  } catch (error) {
    if (error instanceof PartnerImageError) return json({ error: error.code }, error.status);
    return json({ error: 'invalid_input' }, 400);
  }
  if (!submission || submission.galleryImages.length) return json({ error: 'invalid_input' }, 400);
  const body = submission.body;
  if (body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).length === 1 && Object.hasOwn(body, 'schedule_gap_hours')) {
    if (submission.image) return json({ error: 'invalid_input' }, 400);
    if (!Number.isInteger(body.schedule_gap_hours)
      || body.schedule_gap_hours < 2 || body.schedule_gap_hours > 24) {
      return json({ error: 'invalid_input' }, 400);
    }

    try {
      const profiles = await customerRequest(context.locals.customer.id, 'rpc/update_own_talent_schedule_gap', {
        method: 'POST',
        body: { p_schedule_gap_hours: body.schedule_gap_hours },
      });
      const profile = Array.isArray(profiles) ? profiles[0] : null;
      return profile
        ? json({ schedule_gap_hours: profile.schedule_gap_hours })
        : json({ error: 'talent_profile_not_found' }, 404);
    } catch (error) {
      if (error?.code === 'PT404') return json({ error: 'talent_profile_not_found' }, 404);
      if (error?.code === '22023') return json({ error: 'invalid_input' }, 400);
      return json({ error: 'data_unavailable' }, 503);
    }
  }

  const profile = profilePayload(body);
  if (!profile) return json({ error: 'invalid_input' }, 400);
  let upload = null;
  if (submission.image) {
    try {
      upload = await savePartnerImage(submission.image);
    } catch (error) {
      if (error instanceof PartnerImageError) return json({ error: error.code }, error.status);
      return json({ error: 'upload_unavailable' }, 503);
    }
  }
  try {
    const profiles = await customerRequest(context.locals.customer.id, 'rpc/update_own_talent_profile', {
      method: 'POST',
      body: {
        p_name: profile.name,
        p_city: profile.city,
        p_hourly_price: profile.hourly_price,
        p_height_cm: profile.height_cm,
        p_weight_kg: profile.weight_kg,
        p_hobbies: profile.hobbies,
        p_image_url: upload?.url ?? null,
      },
    });
    const updated = Array.isArray(profiles) ? profiles[0] : null;
    // shortcut: replaced uploads remain on disk; add reference-aware cleanup if storage growth needs reclaiming.
    if (!updated && upload) await discardPartnerImage(upload).catch(() => {});
    return updated ? json({ profile: updated }) : json({ error: 'talent_profile_not_found' }, 404);
  } catch (error) {
    if (upload && ['PT404', '22023', '23514'].includes(error?.code)) await discardPartnerImage(upload).catch(() => {});
    if (error?.code === 'PT404') return json({ error: 'talent_profile_not_found' }, 404);
    if (error?.code === '22023') return json({ error: 'invalid_input' }, 400);
    return json({ error: 'data_unavailable' }, 503);
  }
}
