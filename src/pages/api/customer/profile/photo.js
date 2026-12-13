import { customerRequest } from '../../../../lib/postgrest.js';
import { json, roleError } from '../../../../lib/http.js';
import { readCustomerProfilePhoto } from '../../../../lib/talent-application-files.js';

export const prerender = false;

export async function GET(context) {
  const denied = roleError(context, 'customer');
  if (denied) return denied;
  const index = context.url.searchParams.get('index');
  if (!/^(0|1|2)$/.test(index || '')) return json({ error: 'not_found' }, 404);

  try {
    const keys = await customerRequest(context.locals.customer.id, 'rpc/own_customer_profile_photo_keys', {
      method: 'POST',
      body: {},
    });
    if (!Array.isArray(keys) || !keys[Number(index)]) return json({ error: 'not_found' }, 404);
    const image = await readCustomerProfilePhoto(context.locals.customer.id, keys[Number(index)]);
    if (!image) return json({ error: 'not_found' }, 404);
    return new Response(image, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Type': 'image/webp',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return json({ error: 'data_unavailable' }, 503);
  }
}
