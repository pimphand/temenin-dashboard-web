import { requireSecret, signPostgrestJwt } from './security.js';

function url(path) {
  const base = process.env.POSTGREST_URL;
  if (!base) throw new Error('POSTGREST_URL is not configured');
  const parsed = new URL(base);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('POSTGREST_URL must use HTTP or HTTPS');
  return new URL(path, parsed.href.endsWith('/') ? parsed : `${parsed.href}/`);
}

function token(role, subject) {
  return signPostgrestJwt(role, subject, requireSecret('POSTGREST_JWT_SECRET'));
}

export async function rpc(name, body) {
  const response = await fetch(url(`/rpc/${name}`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token('temenin_auth')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`PostgREST RPC failed (${response.status})`);
  const responseBody = await response.text();
  return responseBody ? JSON.parse(responseBody) : null;
}

export async function getFeaturedPartners() {
  const query = new URLSearchParams({
    select: 'id,uuid,name,city,image_url,rating,review_count,review_count_label,hourly_price,category_ids',
    order: 'name.asc',
    limit: '24',
  });
  const response = await fetch(url('/public_partners?' + query), {
    headers: { Authorization: 'Bearer ' + token('temenin_anon') },
  });
  if (!response.ok) throw new Error('Partner lookup failed (' + response.status + ')');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Partner lookup returned an invalid response');
  return rows;
}

async function getPublicTalentBy(field, value) {
  const query = new URLSearchParams({
    select: 'id,uuid,name,image_url,gallery_urls,height_cm,weight_kg,hobbies,rating,review_count,review_count_label,hourly_price,city,category_ids',
    [field]: `eq.${value}`,
    limit: '1',
  });
  const response = await fetch(url('/public_talents?' + query), {
    headers: { Authorization: 'Bearer ' + token('temenin_anon') },
  });
  if (!response.ok) throw new Error('Talent lookup failed (' + response.status + ')');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Talent lookup returned an invalid response');
  return rows[0] || null;
}

export function getPublicTalent(id) {
  return getPublicTalentBy('id', id);
}

export function getPublicTalentByUuid(uuid) {
  return getPublicTalentBy('uuid', uuid);
}

export function getPublicTalentByImage(imageUrl) {
  return getPublicTalentBy('image_url', imageUrl);
}

export async function getServiceCategories() {
  const query = new URLSearchParams({
    select: 'id,name,color,foreground',
    order: 'display_order.asc',
  });
  const response = await fetch(url('/categories?' + query), {
    headers: { Authorization: 'Bearer ' + token('temenin_anon') },
  });
  if (!response.ok) throw new Error('Category lookup failed (' + response.status + ')');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Category lookup returned an invalid response');
  return rows;
}

export async function getOwnAccount(role, id) {
  const table = role === 'customer' ? 'customers' : 'admins';
  const query = new URLSearchParams({ id: `eq.${id}`, select: 'id,email,name' });
  const response = await fetch(url(`/${table}?${query}`), {
    headers: { Authorization: `Bearer ${token(`temenin_${role}`, id)}` },
  });
  if (!response.ok) throw new Error(`PostgREST account lookup failed (${response.status})`);
  const rows = await response.json();
  return rows[0] || null;
}


export function accountingRequest(role, subject, action, body) {
  return signedRequest(role, subject, 'rpc/' + action, { method: 'POST', body });
}

export async function adminRequest(adminId, resource, options = {}) {
  if (!['admin_categories', 'admin_partners', 'admin_partner_categories', 'admin_fee_settings', 'admin_partner_report_access', 'admin_production_orders', 'admin_production_order_details', 'admin_talent_applications', 'admin_customers'].includes(resource)) {
    throw new Error('Unsupported admin resource');
  }
  return signedRequest('admin', adminId, resource, options);
}

export async function adminRpc(adminId, name, body) {
  if (!['set_partner_categories', 'approve_talent_application', 'reject_talent_application', 'mark_talent_application_email_sent', 'clear_talent_application_ktp', 'admin_update_customer', 'soft_delete_customer', 'restore_customer', 'verify_customer_profile', 'admin_customer_profile_files'].includes(name)) throw new Error('Unsupported admin RPC');
  return signedRequest('admin', adminId, 'rpc/' + name, { method: 'POST', body });
}

export async function getCustomerOrders(customerId) {
  const query = new URLSearchParams({
    select: 'id,service_request,service_date,start_time,duration_hours,meeting_place,note,status,created_at,partner_name,start_requested_at,started_at',
    order: 'created_at.desc',
    limit: '100',
  });
  const rows = await signedRequest('customer', customerId, 'customer_orders', { query: Object.fromEntries(query) });
  if (!Array.isArray(rows)) throw new Error('Customer order lookup returned an invalid response');
  return rows;
}

export async function customerRequest(customerId, resource, options = {}) {
  if (!['customers', 'orders', 'customer_orders', 'talent_orders', 'own_talent_profile', 'own_talent_applications', 'own_customer_profile', 'rpc/create_customer_order', 'rpc/submit_talent_application', 'rpc/submit_customer_profile', 'rpc/own_customer_profile_photo_keys', 'rpc/update_own_talent_schedule_gap', 'rpc/update_own_talent_profile', 'rpc/request_order_start', 'rpc/respond_order_start'].includes(resource)) throw new Error('Unsupported customer resource');
  return signedRequest('customer', customerId, resource, options);
}

export async function getCustomerOrderEligibility(customerId) {
  const rows = await customerRequest(customerId, 'own_customer_profile', {
    query: { select: 'profile_complete,verified', limit: '1' },
  });
  if (!Array.isArray(rows)) throw new Error('Customer profile lookup returned an invalid response');
  return {
    profileComplete: rows[0]?.profile_complete === true,
    verified: rows[0]?.verified === true,
  };
}

async function signedRequest(role, subject, resource, options) {
  const { method = 'GET', query = {}, body } = options;
  const params = new URLSearchParams(query);
  const target = '/' + resource + (params.size ? '?' + params : '');
  const headers = { Authorization: 'Bearer ' + token('temenin_' + role, subject), Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers.Prefer = 'return=representation';
  const response = await fetch(url(target), {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const responseBody = await response.text();
  let result = null;
  if (responseBody) {
    try { result = JSON.parse(responseBody); } catch { result = null; }
  }
  if (!response.ok) {
    const error = new Error('Admin PostgREST request failed (' + response.status + ')');
    error.code = result?.code;
    error.reason = result?.message;
    throw error;
  }
  return result;
}
