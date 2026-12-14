import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const customerHome = await readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
const talentHome = await readFile(new URL('../src/pages/mitra/index.astro', import.meta.url), 'utf8');
const talentProfile = await readFile(new URL('../src/pages/mitra/profil.astro', import.meta.url), 'utf8');
const talentOrders = await readFile(new URL('../src/pages/mitra/pesanan.astro', import.meta.url), 'utf8');
const customerProfile = await readFile(new URL('../src/pages/customer/profile.astro', import.meta.url), 'utf8');
const customerProfileComponent = await readFile(new URL('../src/components/customer/CustomerProfile.vue', import.meta.url), 'utf8');
const accountLogout = await readFile(new URL('../src/components/AccountLogout.astro', import.meta.url), 'utf8');
const talentReport = await readFile(new URL('../src/pages/mitra/laporan.astro', import.meta.url), 'utf8');
const middleware = await readFile(new URL('../src/middleware.js', import.meta.url), 'utf8');
const customerShell = await readFile(new URL('../src/layouts/CustomerShell.astro', import.meta.url), 'utf8');

test('customer homepage redirects linked talent to its separate dashboard', () => {
  assert.match(customerHome, /if \(talentAccount\) return Astro\.redirect\(["']\/mitra["']\)/);
  assert.doesNotMatch(customerHome, /talent_orders|order_accounting_report|Riwayat Pesanan|Total pendapatan/);
});

test('talent dashboard uses talent-scoped data and keeps its summary separate', () => {
  assert.match(talentHome, /own_talent_profile/);
  assert.match(talentHome, /talent_orders/);
  assert.match(talentHome, /order_accounting_report/);
  assert.match(talentHome, /Riwayat Pesanan/);
  assert.match(talentHome, /Total pendapatan/);
  assert.match(talentHome, /if \(!profileLoadFailed && !isTalent\) return Astro\.redirect\('\/'\)/);
});

test('talent dashboard route requires a customer session', () => {
  assert.match(middleware, /pathname === '\/mitra' \|\| pathname === '\/mitra\/'/);
  assert.match(middleware, /customerApi \|\| partnerPage \|\| customerPage \? 'customer'/);
});

test('verified talent profile shows the blue check beside the shared header name', () => {
  assert.match(talentHome, /profileVerified=\{isTalent\}/);
  assert.match(talentProfile, /profileVerified=\{Boolean\(profile\)\}/);
  assert.match(talentOrders, /profileVerified=\{isTalent\}/);
  assert.match(talentReport, /profileVerified=\{profileVerified\}/);
  assert.match(talentReport, /own_talent_profile/);
  assert.match(customerShell, /profileVerified &&/);
  assert.match(customerShell, /\.verified-check[\s\S]*?color: #2563eb/);
});

test('talent profile loads its linked record and exposes an update form', () => {
  assert.match(talentProfile, /own_talent_profile/);
  assert.match(talentProfile, /partner_id,name,city,hourly_price,height_cm,weight_kg,hobbies,image_url/);
  assert.match(talentProfile, /api\/customer\/talent-profile/);
  assert.match(talentProfile, /id="profile-update"/);
  assert.match(talentProfile, /type="file" accept="image\/jpeg,image\/webp"/);
  assert.match(talentProfile, /font-size: var\(--type-meta\)/);
  assert.doesNotMatch(talentProfile, /Lihat profil publik/);
  assert.match(middleware, /pathname === '\/mitra\/profil'/);
  assert.match(customerShell, /href="\/mitra\/profil"/);
  assert.match(customerShell, /talent-nav/);
  assert.doesNotMatch(customerShell, /data-theme-toggle/);
  assert.match(talentProfile, /data-theme-toggle/);
  assert.match(customerProfileComponent, /data-theme-toggle/);
});

test('talent schedule gap setting lives in the profile settings menu', () => {
  assert.match(talentProfile, /schedule_gap_hours/);
  assert.match(talentProfile, /<details class="profile-settings">[\s\S]*?Pengaturan[\s\S]*?Jeda antar pesanan/);
  assert.match(talentProfile, /body: JSON\.stringify\(\{ schedule_gap_hours:/);
  assert.doesNotMatch(talentOrders, /schedule_gap_hours|talent-schedule-settings|Jeda antar pesanan/);
});

test('customer and mitra logout actions appear on their profile pages, not in the shared header', () => {
  assert.doesNotMatch(customerShell, /id="logout"|Keluar|logout-feedback/);
  assert.match(customerProfile, /<AccountLogout\s*\/>/);
  assert.match(talentProfile, /<AccountLogout\s*\/>/);
  assert.match(accountLogout, /api\/auth\/customer\/logout/);
});

test('talent report shares the dashboard shell and report navigation state', () => {
  assert.match(talentReport, /<CustomerShell/);
  assert.match(talentReport, /active="report"/);
  assert.match(talentReport, /<AccountingReport report=\{report\}/);
  assert.doesNotMatch(talentReport, /partner-logout|data-theme-toggle/);
});
