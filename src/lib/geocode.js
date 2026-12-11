const CACHE_LIMIT = 200;
const MIN_INTERVAL_MS = 1000;
const QUOTA_LIMIT = 12;
const QUOTA_WINDOW_MS = 60_000;
const QUOTA_SUBJECT_LIMIT = 1000;
const cache = new Map();
const quotas = new Map();
let lastRequestAt = 0;
let gate = Promise.resolve();

export function formatAddress(result) {
  if (!result || typeof result !== 'object') return null;
  const address = result.address && typeof result.address === 'object' ? result.address : {};
  const street = [address.road || address.pedestrian || address.footway || address.path, address.house_number]
    .filter(Boolean)
    .join(' ');
  const locality = address.village || address.suburb || address.neighbourhood || address.hamlet;
  const city = address.city || address.town || address.county || address.municipality;
  const parts = [street, locality, city, address.state].filter(Boolean);
  const label = [...new Set(parts)].join(', ');
  if (label) return label;
  const displayName = typeof result.display_name === 'string' ? result.display_name.trim() : '';
  return displayName ? displayName.slice(0, 500) : null;
}

// Callers queue on this gate so concurrent lookups cannot both pass the
// interval check and exceed the geocoder's one-request-per-second allowance.
async function throttle() {
  const previous = gate;
  let release;
  gate = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    const wait = MIN_INTERVAL_MS - (Date.now() - lastRequestAt);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
  } finally {
    release();
  }
}

export function takeReverseGeocodeQuota(subject) {
  if (typeof subject !== 'string' || !subject) return false;
  const now = Date.now();
  const entry = quotas.get(subject);
  if (!entry || now - entry.startedAt >= QUOTA_WINDOW_MS) {
    if (!entry && quotas.size >= QUOTA_SUBJECT_LIMIT) quotas.delete(quotas.keys().next().value);
    quotas.set(subject, { startedAt: now, count: 1 });
    return true;
  }
  if (entry.count >= QUOTA_LIMIT) return false;
  entry.count += 1;
  return true;
}

export async function reverseGeocode(latitude, longitude) {
  const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  if (cache.has(key)) return cache.get(key);
  await throttle();
  const url = new URL('/reverse', process.env.GEOCODER_URL || 'https://nominatim.openstreetmap.org');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('lat', String(latitude));
  url.searchParams.set('lon', String(longitude));
  url.searchParams.set('zoom', '18');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('accept-language', 'id');
  const response = await fetch(url, {
    headers: {
      'User-Agent': process.env.GEOCODER_USER_AGENT || 'Temenin/1.0 (reverse geocoding prototype)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('Geocoder request failed (' + response.status + ')');
  const address = formatAddress(await response.json());
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
  cache.set(key, address);
  return address;
}
