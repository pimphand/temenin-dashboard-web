import { getPublicTalent } from '../../../../../lib/postgrest.js';
import { readTalentApplicationPhoto } from '../../../../../lib/talent-application-files.js';

export const prerender = false;

export async function GET(context) {
  const { partnerId, applicationId, photo } = context.params;
  if (!/^[1-9]\d{0,9}$/.test(partnerId || '')
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(applicationId || '')
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(photo || '')) {
    return new Response(null, { status: 404 });
  }
  try {
    const talent = await getPublicTalent(partnerId);
    const url = `/images/talents/${partnerId}/${applicationId}/${photo}.webp`;
    const photos = [talent?.image_url, ...(Array.isArray(talent?.gallery_urls) ? talent.gallery_urls : [])];
    if (!talent || !photos.includes(url)) return new Response(null, { status: 404 });
    const image = await readTalentApplicationPhoto(applicationId, photo);
    return image
      ? new Response(image, { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' } })
      : new Response(null, { status: 404 });
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
