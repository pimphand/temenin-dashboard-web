import { adminRequest } from '../../../../../lib/postgrest.js';
import { authorizeAdmin } from '../../../../../lib/admin-content.js';
import { json } from '../../../../../lib/http.js';
import { readTalentApplicationKtp, readTalentApplicationPhoto } from '../../../../../lib/talent-application-files.js';

export const prerender = false;

export async function GET(context) {
  const denied = authorizeAdmin(context);
  if (denied) return denied;
  const id = context.params.id || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: 'not_found' }, 404);
  }

  try {
    const [application] = await adminRequest(context.locals.admin.id, 'admin_talent_applications', {
      query: { id: 'eq.' + id, select: 'id,status,ktp_storage_key,ktp_mime,photo_storage_keys', limit: '1' },
    });
    if (!application) return json({ error: 'not_found' }, 404);
    const kind = context.url.searchParams.get('kind');
    let body;
    let contentType;
    let disposition;
    if (kind === 'ktp' && application.status === 'pending' && application.ktp_storage_key) {
      body = await readTalentApplicationKtp(id, application.ktp_storage_key);
      contentType = application.ktp_mime;
      const extension = contentType === 'image/jpeg' ? 'jpg' : contentType === 'image/png' ? 'png' : 'webp';
      disposition = `attachment; filename="dokumen-ktp.${extension}"`;
    } else if (kind === 'photo') {
      const index = context.url.searchParams.get('index');
      const keys = Array.isArray(application.photo_storage_keys) ? application.photo_storage_keys : [];
      if (!/^(0|[1-2])$/.test(index || '') || Number(index) >= keys.length) return json({ error: 'not_found' }, 404);
      body = await readTalentApplicationPhoto(id, keys[Number(index)]);
      contentType = 'image/webp';
      disposition = 'inline';
    } else {
      return json({ error: 'not_found' }, 404);
    }
    if (!body) return json({ error: 'not_found' }, 404);
    return new Response(body, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': disposition,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return json({ error: 'data_unavailable' }, 503);
  }
}
