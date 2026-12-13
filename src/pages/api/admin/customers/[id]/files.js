import { adminDataError, authorizeAdmin } from '../../../../../lib/admin-content.js';
import { json } from '../../../../../lib/http.js';
import { adminRpc } from '../../../../../lib/postgrest.js';
import {
  readCustomerProfileKtp,
  readCustomerProfilePhoto,
} from '../../../../../lib/talent-application-files.js';

export const prerender = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(context) {
  const denied = authorizeAdmin(context);
  if (denied) return denied;
  const id = context.params.id || '';
  if (!UUID.test(id)) return json({ error: 'not_found' }, 404);

  try {
    const files = await adminRpc(context.locals.admin.id, 'admin_customer_profile_files', { p_customer_id: id });
    const kind = context.url.searchParams.get('kind');
    let body;
    let contentType;
    if (kind === 'ktp' && files?.ktp_storage_key) {
      body = await readCustomerProfileKtp(id, files.ktp_storage_key);
      contentType = files.ktp_mime;
    } else if (kind === 'photo') {
      const index = context.url.searchParams.get('index');
      const keys = Array.isArray(files?.photo_storage_keys) ? files.photo_storage_keys : [];
      if (!/^(0|[1-2])$/.test(index || '') || Number(index) >= keys.length) return json({ error: 'not_found' }, 404);
      body = await readCustomerProfilePhoto(id, keys[Number(index)]);
      contentType = 'image/webp';
    } else {
      return json({ error: 'not_found' }, 404);
    }
    if (!body) return json({ error: 'not_found' }, 404);
    return new Response(body, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (error?.code === 'PT404') return json({ error: 'not_found' }, 404);
    return adminDataError(error);
  }
}
