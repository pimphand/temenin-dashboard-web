import { adminDataError, authorizeAdmin, categoryPayload } from '../../../../lib/admin-content.js';
import { json, readJson } from '../../../../lib/http.js';
import { adminRequest } from '../../../../lib/postgrest.js';

export const prerender = false;

export async function PATCH(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 40) return json({ error: 'invalid_input' }, 400);
  const category = categoryPayload(await readJson(context.request));
  if (!category) return json({ error: 'invalid_input' }, 400);
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_categories', {
      method: 'PATCH', query: { id: 'eq.' + id, select: 'id,name,color,foreground,display_order' }, body: category,
    });
    return rows.length ? json({ category: rows[0] }) : json({ error: 'not_found' }, 404);
  } catch (error) {
    return adminDataError(error);
  }
}

export async function DELETE(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const id = context.params.id;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 40) return json({ error: 'invalid_input' }, 400);
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_categories', {
      method: 'DELETE', query: { id: 'eq.' + id, select: 'id' },
    });
    return rows.length ? json({ ok: true }) : json({ error: 'not_found' }, 404);
  } catch (error) {
    return adminDataError(error);
  }
}
