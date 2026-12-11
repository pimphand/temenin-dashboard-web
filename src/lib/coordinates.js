const coordinatePattern = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

export function parseCoordinates(value) {
  if (typeof value !== 'string') return null;
  const match = coordinatePattern.exec(value);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

export function mapLinks(latitude, longitude) {
  const lat = latitude.toFixed(6);
  const lng = longitude.toFixed(6);
  return {
    openstreetmap: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`,
    directions: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  };
}

export function mapSearchLink(query) {
  const text = typeof query === 'string' ? query.trim().slice(0, 200) : '';
  return text ? 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(text) : null;
}
