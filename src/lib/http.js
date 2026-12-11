export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function readJson(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function httpUrl(value) {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

function configuredOriginOrNull() {
  try {
    return configuredOrigin();
  } catch {
    return null;
  }
}

export function sameOrigin(request) {
  const origin = httpUrl(request.headers.get('origin') || '');
  if (!origin) return false;
  // Served host wins so local dev, preview, and TLS-terminating proxies work
  // even when APP_ORIGIN still names another deployment. A proxy may expose an
  // internal http URL for a public https page, so only the host must match.
  const served = httpUrl(request.url);
  if (served && origin.host === served.host) return true;
  return origin.origin === configuredOriginOrNull();
}

export function originSummary(request) {
  const describe = (value) => {
    const parsed = httpUrl(value);
    return parsed ? parsed.origin : 'invalid';
  };
  return `origin=${describe(request.headers.get('origin') || '')} url=${describe(request.url)}`;
}

export function roleError(context, role) {
  const principal = context.locals[role];
  if (principal) return null;
  const other = role === 'admin' ? context.locals.customer : context.locals.admin;
  return json({ error: other ? 'forbidden' : 'unauthorized' }, other ? 403 : 401);
}

export function configuredOrigin() {
  const value = process.env.APP_ORIGIN;
  if (!value) throw new Error('APP_ORIGIN is not configured');
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== value.replace(/\/$/, '')) {
    throw new Error('APP_ORIGIN must be an origin without a path');
  }
  return parsed.origin;
}
