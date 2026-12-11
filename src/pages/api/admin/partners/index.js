import { adminDataError, authorizeAdmin, partnerCategoryIds, partnerPayload } from '../../../../lib/admin-content.js';
import { json } from '../../../../lib/http.js';
import { discardPartnerImage, PartnerImageError, readPartnerSubmission, savePartnerImage } from '../../../../lib/partner-image.js';
import { adminRequest, adminRpc } from '../../../../lib/postgrest.js';

export const prerender = false;
const fields = 'id,name,image_url,gender,rating,review_count,review_count_label,hourly_price,city,distance_km,online,age,languages,completed_activities,biography,active,verified,height_cm,weight_kg,hobbies,gallery_urls';

export async function GET(context) {
  const denied = authorizeAdmin(context);
  if (denied) return denied;
  try {
    const [partners, links] = await Promise.all([
      adminRequest(context.locals.admin.id, 'admin_partners', {
        query: { select: fields, order: 'id.asc', limit: '500' },
      }),
      adminRequest(context.locals.admin.id, 'admin_partner_categories', {
        query: { select: 'partner_id,category_id,category_name', order: 'display_order.asc,partner_id.asc', limit: '5000' },
      }),
    ]);
    const categoriesByPartner = new Map();
    for (const link of links) {
      const entry = categoriesByPartner.get(link.partner_id) ?? { category_ids: [], category_names: [] };
      entry.category_ids.push(link.category_id);
      entry.category_names.push(link.category_name);
      categoriesByPartner.set(link.partner_id, entry);
    }
    return json({
      partners: partners.map((partner) => ({
        ...partner,
        category_ids: categoriesByPartner.get(partner.id)?.category_ids ?? [],
        category_names: categoriesByPartner.get(partner.id)?.category_names ?? [],
      })),
    });
  } catch (error) {
    return adminDataError(error);
  }
}

export async function POST(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  let submission;
  try {
    submission = await readPartnerSubmission(context.request);
  } catch (error) {
    if (error instanceof PartnerImageError) return json({ error: error.code }, error.status);
    return json({ error: 'invalid_input' }, 400);
  }
  if (!submission) return json({ error: 'invalid_input' }, 400);
  const categoryIds = partnerCategoryIds(submission.body.category_ids ?? []);
  if (!categoryIds) return json({ error: 'invalid_input' }, 400);
  let upload = null;
  let payload = submission.body;
  if (submission.image !== null) {
    try {
      upload = await savePartnerImage(submission.image);
      payload = { ...payload, image_url: upload.url };
    } catch (error) {
      if (error instanceof PartnerImageError) return json({ error: error.code }, error.status);
      return json({ error: 'upload_unavailable' }, 503);
    }
  }
  const partner = partnerPayload(payload);
  if (!partner) {
    if (upload) await discardPartnerImage(upload);
    return json({ error: 'invalid_input' }, 400);
  }
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_partners', {
      method: 'POST', query: { select: fields }, body: partner,
    });
    if (!rows.length) return json({ error: 'data_unavailable' }, 503);
    try {
      await adminRpc(context.locals.admin.id, 'set_partner_categories', {
        p_partner_id: rows[0].id,
        p_category_ids: categoryIds,
      });
    } catch {
      return json({ error: 'category_update_failed' }, 409);
    }
    return json({ partner: rows[0] }, 201);
  } catch (error) {
    // shortcut: a failed PostgREST response may follow a committed write, so failed writes can leave orphaned files.
    return adminDataError(error);
  }
}
