import { json, roleError, sameOrigin } from './http.js';
import { validAdminOrderStatus } from './order-status.js';

const categoryIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const imagePathPattern = /^\/images\/[A-Za-z0-9/_-]+\.(?:jpg|webp)$/;

function text(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
}

function number(value, min, max, integer = false) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)) ? value : null;
}

function stringList(value, maxItems, maxLength, pattern) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const items = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const normalized = item.trim();
    if (!normalized) continue;
    if (normalized.length > maxLength || (pattern && !pattern.test(normalized))) return null;
    if (!items.includes(normalized)) items.push(normalized);
  }
  return items;
}

export function authorizeAdmin(context, write = false) {
  const denied = roleError(context, 'admin');
  return denied || (write && !sameOrigin(context.request) ? json({ error: 'forbidden' }, 403) : null);
}

export function categoryPayload(body, includeId = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const id = includeId && typeof body.id === 'string' && categoryIdPattern.test(body.id) && body.id.length <= 40 ? body.id : null;
  const name = text(body.name, 80);
  const color = typeof body.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.color) ? body.color : null;
  const foreground = typeof body.foreground === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.foreground) ? body.foreground : null;
  const display_order = number(body.display_order, 1, 32767, true);
  if ((includeId && !id) || !name || !color || !foreground || display_order === null) return null;
  return { ...(includeId ? { id } : {}), name, color, foreground, display_order };
}

export function partnerPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const name = text(body.name, 120);
  const image_url = body.image_url === null || body.image_url === '' ? null : typeof body.image_url === 'string' && imagePathPattern.test(body.image_url) ? body.image_url : undefined;
  const gender = text(body.gender, 40);
  const rating = number(body.rating, 0, 5) !== null && Math.round(body.rating * 10) === body.rating * 10 ? body.rating : null;
  const review_count = number(body.review_count, 0, 2147483647, true);
  const review_count_label = text(body.review_count_label, 32);
  const hourly_price = number(body.hourly_price, 1, 2147483647, true);
  const city = text(body.city, 120);
  const distance_km = number(body.distance_km, 0, 999.9) !== null && Math.round(body.distance_km * 10) === body.distance_km * 10 ? body.distance_km : null;
  const online = typeof body.online === 'boolean' ? body.online : null;
  const age = number(body.age, 18, 120, true);
  const languages = text(body.languages, 200);
  const completed_activities = number(body.completed_activities, 0, 2147483647, true);
  const biography = text(body.biography, 3000);
  const hasHeight = body.height_cm !== undefined && body.height_cm !== null && body.height_cm !== '';
  const height_cm = hasHeight ? number(body.height_cm, 100, 250, true) : null;
  const hasWeight = body.weight_kg !== undefined && body.weight_kg !== null && body.weight_kg !== '';
  const weight_kg = hasWeight ? number(body.weight_kg, 25, 300, true) : null;
  const hobbies = stringList(body.hobbies, 12, 80);
  const gallery_urls = stringList(body.gallery_urls, 8, 220, imagePathPattern);
  const active = typeof body.active === 'boolean' ? body.active : null;
  const verified = typeof body.verified === 'boolean' ? body.verified : null;
  if (!name || image_url === undefined || !gender || rating === null || review_count === null || !review_count_label || hourly_price === null || !city || distance_km === null || online === null || age === null || !languages || completed_activities === null || !biography || (hasHeight && height_cm === null) || (hasWeight && weight_kg === null) || hobbies === null || gallery_urls === null || active === null || verified === null) return null;
  return { name, image_url, gender, rating, review_count, review_count_label, hourly_price, city, distance_km, online, age, languages, completed_activities, biography, height_cm, weight_kg, hobbies, gallery_urls, active, verified };
}

export function partnerCategoryIds(value) {
  if (!Array.isArray(value) || value.length > 50) return null;
  const ids = [];
  for (const id of value) {
    if (typeof id !== 'string' || id.length > 40 || !categoryIdPattern.test(id)) return null;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function feeSettingsPayload(body) {
  const { app_fee_type, app_fee_value } = body ?? {};
  if (app_fee_type === 'percent') {
    if (number(app_fee_value, 0, 100) === null || !/^\d+(\.\d{1,2})?$/.test(String(app_fee_value))) return null;
  } else if (app_fee_type !== 'fixed' || number(app_fee_value, 0, 2147483647, true) === null) {
    return null;
  }
  return { app_fee_type, app_fee_value };
}

export function validOrderStatus(value) {
  return validAdminOrderStatus(value);
}

export function adminDataError(error) {
  if (error?.code === '23505' || error?.code === '23503') return json({ error: 'conflict' }, 409);
  if (error?.code === '23514' || error?.code === '22P02') return json({ error: 'invalid_input' }, 400);
  return json({ error: 'data_unavailable' }, 503);
}
