import { adminDataError, authorizeAdmin, partnerCategoryIds, partnerPayload } from '../../../../lib/admin-content.js';
import { json } from '../../../../lib/http.js';
import { discardPartnerImage, PartnerImageError, readPartnerSubmission, savePartnerImages } from '../../../../lib/partner-image.js';
import { adminRequest, adminRpc } from '../../../../lib/postgrest.js';

export const prerender = false;
const fields = 'id,name,image_url,gender,rating,review_count,review_count_label,hourly_price,city,distance_km,online,age,languages,completed_activities,biography,active,verified,height_cm,weight_kg,hobbies,gallery_urls';

function partnerId(value) {
  return /^[1-9]\d{0,8}$/.test(value) ? value : null;
}

export async function PATCH(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = partnerId(context.params.id);
  if (!id) return json({ error: 'invalid_input' }, 400);
  let submission;
  try {
    submission = await readPartnerSubmission(context.request);
  } catch (error) {
    if (error instanceof PartnerImageError) return json({ error: error.code }, error.status);
    return json({ error: 'invalid_input' }, 400);
  }
  if (!submission) return json({ error: 'invalid_input' }, 400);
  const hasCategorySelection = 'category_ids' in submission.body;
  const categoryIds = hasCategorySelection ? partnerCategoryIds(submission.body.category_ids) : null;
  if (hasCategorySelection && !categoryIds) return json({ error: 'invalid_input' }, 400);
  let uploads = [];
  let payload = submission.body;
  try {
    uploads = await savePartnerImages([...(submission.image !== null ? [submission.image] : []), ...submission.galleryImages]);
    const galleryUploads = uploads.slice(submission.image === null ? 0 : 1);
    if (submission.image !== null) payload = { ...payload, image_url: uploads[0].url };
    if (galleryUploads.length && Array.isArray(payload.gallery_urls ?? [])) {
      payload = { ...payload, gallery_urls: [...(payload.gallery_urls ?? []), ...galleryUploads.map((upload) => upload.url)] };
    }
  } catch (error) {
    if (error instanceof PartnerImageError) return json({ error: error.code }, error.status);
    return json({ error: 'upload_unavailable' }, 503);
  }
  const partner = partnerPayload(payload);
  if (!partner) {
    await Promise.all(uploads.map(discardPartnerImage));
    return json({ error: 'invalid_input' }, 400);
  }
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_partners', {
      method: 'PATCH', query: { id: 'eq.' + id, select: fields }, body: partner,
    });
    if (!rows.length) {
      await Promise.all(uploads.map(discardPartnerImage));
      return json({ error: 'not_found' }, 404);
    }
    if (categoryIds) {
      try {
        await adminRpc(context.locals.admin.id, 'set_partner_categories', {
          p_partner_id: rows[0].id,
          p_category_ids: categoryIds,
        });
      } catch {
        return json({ error: 'category_update_failed' }, 409);
      }
    }
    return json({ partner: rows[0] });
  } catch (error) {
    // shortcut: a failed PostgREST response may follow a committed write, so failed writes can leave orphaned files.
    return adminDataError(error);
  }
}

export async function DELETE(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = partnerId(context.params.id);
  if (!id) return json({ error: 'invalid_input' }, 400);
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_partners', {
      method: 'DELETE', query: { id: 'eq.' + id, select: 'id' },
    });
    return rows.length ? json({ ok: true }) : json({ error: 'not_found' }, 404);
  } catch (error) {
    return adminDataError(error);
  }
}
