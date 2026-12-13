import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeAdmin, categoryPayload, feeSettingsPayload, partnerCategoryIds, partnerPayload, validOrderStatus } from '../src/lib/admin-content.js';

const partner = {
  name: 'Mitra Contoh', image_url: '/images/partners/partner-01.jpg', gender: 'Wanita',
  rating: 4.5, review_count: 8, review_count_label: '8', hourly_price: 50000,
  city: 'Jakarta', distance_km: 1.2, online: true, age: 24,
  languages: 'Indonesia, Inggris', completed_activities: 12,
  biography: 'Profil mitra contoh.', active: true, verified: false,
};

test('category payload accepts prototype fields and keeps category ids immutable on edit', () => {
  assert.deepEqual(categoryPayload({ id: 'teman-makan', name: 'Teman Makan', color: '#EFF6FF', foreground: '#2563EB', display_order: 1 }, true), {
    id: 'teman-makan', name: 'Teman Makan', color: '#EFF6FF', foreground: '#2563EB', display_order: 1,
  });
  assert.deepEqual(categoryPayload({ id: 'ignored', name: 'Makan', color: '#EFF6FF', foreground: '#2563EB', display_order: 2 }), {
    name: 'Makan', color: '#EFF6FF', foreground: '#2563EB', display_order: 2,
  });
  assert.equal(categoryPayload({ id: '../bad', name: 'Makan', color: '#fff', foreground: '#2563EB', display_order: 2 }, true), null);
});

test('partner payload only accepts public image paths and valid profile values', () => {
  assert.equal(partnerPayload(partner).name, 'Mitra Contoh');
  assert.equal('is_production' in partnerPayload(partner), false);
  assert.equal(partnerPayload({ ...partner, image_url: '/images/partners/uploads/0123456789abcdef0123456789abcdef0123456789abcdef.webp' }).name, 'Mitra Contoh');
  assert.equal(partnerPayload({ ...partner, image_url: 'https://example.invalid/photo.jpg' }), null);
  assert.equal(partnerPayload({ ...partner, image_url: '/images/../secret.jpg' }), null);
  assert.equal(partnerPayload({ ...partner, image_url: '/images/partners/uploads/../secret.jpg' }), null);
  assert.equal(partnerPayload({ ...partner, rating: 4.55 }), null);
});

test('talent profile details validate measurements, hobbies, and gallery paths', () => {
  const emptyDetails = partnerPayload(partner);
  assert.equal(emptyDetails.height_cm, null);
  assert.equal(emptyDetails.weight_kg, null);
  assert.deepEqual(emptyDetails.hobbies, []);
  assert.deepEqual(emptyDetails.gallery_urls, []);
  const details = {
    ...partner,
    height_cm: 178,
    weight_kg: 72,
    hobbies: [' Membaca ', 'Memasak', 'Membaca'],
    gallery_urls: ['/images/talent/one.jpg', '/images/talent/two.webp'],
  };
  assert.deepEqual(partnerPayload(details), {
    ...partner,
    height_cm: 178,
    weight_kg: 72,
    hobbies: ['Membaca', 'Memasak'],
    gallery_urls: ['/images/talent/one.jpg', '/images/talent/two.webp'],
  });
  assert.equal(partnerPayload({ ...partner, height_cm: 251 }), null);
  assert.equal(partnerPayload({ ...partner, weight_kg: 24 }), null);
  assert.equal(partnerPayload({ ...partner, hobbies: ['hobi', 3] }), null);
  assert.equal(partnerPayload({ ...partner, gallery_urls: ['https://example.invalid/photo.jpg'] }), null);
  assert.equal(partnerPayload({ ...partner, gallery_urls: new Array(9).fill('/images/talent/photo.jpg') }), null);
});

test('partner category selection accepts valid ids, dedupes, and rejects malformed input', () => {
  assert.deepEqual(partnerCategoryIds([]), []);
  assert.deepEqual(partnerCategoryIds(['teman-makan', 'belanja']), ['teman-makan', 'belanja']);
  assert.deepEqual(partnerCategoryIds(['makan', 'makan']), ['makan']);
  for (const invalid of [null, 'makan', ['Makan'], ['../bad'], [''], ['a'.repeat(41)], ['makan', 5], new Array(51).fill('makan')]) {
    assert.equal(partnerCategoryIds(invalid), null);
  }
});

test('admin order status updates allow production workflow but not customer cancellation', () => {
  for (const status of ['menunggu_admin', 'dikonfirmasi_admin', 'selesai', 'ditolak_admin']) assert.equal(validOrderStatus(status), true);
  assert.equal(validOrderStatus('berjalan'), false);
  assert.equal(validOrderStatus('dibatalkan_customer'), false);
  assert.equal(validOrderStatus('dibayar'), false);
});

test('admin writes require both an admin session and a same-origin request', () => {
  const request = new Request('https://temenin.invalid/api/admin/categories', { method: 'POST', headers: { origin: 'https://temenin.invalid' } });
  assert.equal(authorizeAdmin({ request, locals: { admin: null, customer: null } }, true).status, 401);
  assert.equal(authorizeAdmin({ request: new Request(request.url, { method: 'POST', headers: { origin: 'https://attacker.invalid' } }), locals: { admin: { id: 'admin-1' } } }, true).status, 403);
  assert.equal(authorizeAdmin({ request, locals: { admin: { id: 'admin-1' } } }, true), null);
});

test('fee settings accept one application fee and validate its unit and value', () => {
  const percent = { app_fee_type: 'percent', app_fee_value: 12.35 };
  const fixed = { app_fee_type: 'fixed', app_fee_value: 20000 };
  assert.deepEqual(feeSettingsPayload({ ...percent, ignored_field: true, id: 2 }), percent);
  assert.deepEqual(feeSettingsPayload(fixed), fixed);
  assert.deepEqual(feeSettingsPayload({ ...percent, app_fee_value: 0 }), { ...percent, app_fee_value: 0 });
  for (const app_fee_value of [-1, 100.01, 1.001, '12.35', null]) {
    assert.equal(feeSettingsPayload({ ...percent, app_fee_value }), null);
  }
  for (const app_fee_value of [-1, 1.5, 2147483648]) {
    assert.equal(feeSettingsPayload({ ...fixed, app_fee_value }), null);
  }
  assert.equal(feeSettingsPayload({ ...fixed, app_fee_type: 'unknown' }), null);
  assert.equal(feeSettingsPayload({ app_fee_type: 'percent' }), null);
});
