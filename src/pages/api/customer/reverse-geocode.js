import { reverseGeocode, takeReverseGeocodeQuota } from '../../../lib/geocode.js';
import { json, readJson, sameOrigin } from '../../../lib/http.js';

export const prerender = false;

export async function POST(context) {
  if (!sameOrigin(context.request)) return json({ error: 'forbidden' }, 403);
  const body = await readJson(context.request);
  const latitude = Number(body?.latitude);
  const longitude = Number(body?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return json({ error: 'invalid_input' }, 400);
  }
  if (!takeReverseGeocodeQuota(context.locals.customer?.id)) return json({ error: 'rate_limited' }, 429);
  try {
    const address = await reverseGeocode(latitude, longitude);
    return address ? json({ address }) : json({ error: 'address_not_found' }, 404);
  } catch {
    return json({ error: 'geocoder_unavailable' }, 503);
  }
}
