import { adminDataError, authorizeAdmin, categoryPayload } from '../../../../lib/admin-content.js';
import { json, readJson } from '../../../../lib/http.js';
import { adminRequest } from '../../../../lib/postgrest.js';

export const prerender = false;

export async function GET(context) {
  const denied = authorizeAdmin(context);
  if (denied) return denied;
  try {
    const categories = await adminRequest(context.locals.admin.id, 'admin_categories', {
      query: { select: 'id,name,color,foreground,display_order', order: 'display_order.asc', limit: '500' },
    });
    return json({ categories });
  } catch (error) {
    return adminDataError(error);
  }
}

export async function POST(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const category = categoryPayload(await readJson(context.request), true);
  if (!category) return json({ error: 'invalid_input' }, 400);
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_categories', {
      method: 'POST', query: { select: 'id,name,color,foreground,display_order' }, body: category,
    });
    return json({ category: rows[0] }, 201);
  } catch (error) {
    return adminDataError(error);
  }
}
