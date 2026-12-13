const POSTAL_CODE = /^\d{5}$/;

function field(value, maxLength = 100) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return text.length <= maxLength ? text : '';
}

export function normalizePostalCodeLocations(data, postalCode) {
  if (!Array.isArray(data)) throw new Error('Invalid postal code response');
  return data.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const code = typeof item.code === 'number' && Number.isInteger(item.code)
      ? String(item.code).padStart(5, '0')
      : field(item.code, 5);
    const location = {
      postal_code: code,
      village: field(item.village),
      district: field(item.district),
      city: field(item.regency),
      province: field(item.province),
    };
    return code === postalCode && location.village && location.district
      && location.city && location.province ? [location] : [];
  });
}

async function fetchPostalCode(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (response.status < 500 || attempt === 1) return response;
    } catch (error) {
      if (attempt === 1) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Postal code lookup failed');
}

export async function searchPostalCode(postalCode, env = process.env) {
  if (!POSTAL_CODE.test(postalCode)) throw new Error('Invalid postal code');
  const apiUrl = env.POSTAL_CODE_API_URL || import.meta.env?.POSTAL_CODE_API_URL;
  if (!apiUrl) throw new Error('POSTAL_CODE_API_URL is not configured');
  const url = new URL(apiUrl);
  if (url.protocol !== 'https:') throw new Error('POSTAL_CODE_API_URL must use HTTPS');
  url.searchParams.set('q', postalCode);
  const response = await fetchPostalCode(url);
  if (!response.ok) throw new Error('Postal code lookup failed');
  const result = await response.json();
  if ((result.statusCode !== undefined && Number(result.statusCode) !== 200)
    || (result.code !== undefined && result.code !== 'OK')) {
    throw new Error('Postal code lookup failed');
  }
  return normalizePostalCodeLocations(result.data, postalCode);
}
