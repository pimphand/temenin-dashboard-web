import { adminDataError, authorizeAdmin, feeSettingsPayload } from '../../../lib/admin-content.js';
import { json, readJson } from '../../../lib/http.js';
import { adminRequest } from '../../../lib/postgrest.js';

export const prerender = false;

async function requestSettings(context, method, body) {
  try {
    const rows = await adminRequest(context.locals.admin.id, 'admin_fee_settings', {
      method,
      query: { id: 'eq.1', select: 'app_fee_type,app_fee_value' },
      body,
    });
    return rows?.length ? json({ settings: rows[0] }) : json({ error: 'data_unavailable' }, 503);
  } catch (error) {
    return adminDataError(error);
  }
}

export async function GET(context) {
  const denied = authorizeAdmin(context);
  return denied || requestSettings(context, 'GET');
}

export async function PATCH(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const settings = feeSettingsPayload(await readJson(context.request));
  if (!settings) return json({ error: 'invalid_input' }, 400);
  return requestSettings(context, 'PATCH', settings);
}
