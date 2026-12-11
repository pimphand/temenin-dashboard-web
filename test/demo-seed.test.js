import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseSeedCsv, splitSeedQueries } from '../scripts/db.mjs';

const csv = readFileSync(new URL('../db/seeds/0001_prototype_content.csv', import.meta.url), 'utf8').trimEnd();
const migration = readFileSync(new URL('../db/migrations/0002_demo_content.sql', import.meta.url), 'utf8');
const imageMigration = migration;
const adminMigration = migration;
const prototype = readFileSync(new URL('../temenin.html', import.meta.url), 'utf8');
const { payload } = parseSeedCsv(csv);
const seedSql = readFileSync(new URL('../db/seeds/0001_prototype_content.sql', import.meta.url), 'utf8');

function publicImage(url) {
  assert.match(url, /^\/images\/[a-z0-9/-]+\.(?:jpg|webp)$/);
  return readFileSync(new URL('../public' + url, import.meta.url));
}

test('prototype seed contains records and public image URLs only', () => {
  assert.equal(payload.categories.length, 6);
  assert.equal(payload.partners.length, 12);
  assert.equal(payload.reviews.length, 4);
  assert.equal(payload.notifications.length, 3);
  assert.equal(payload.customers.length, 6);
  assert.equal(payload.customerOrders.length, 4);
  assert.equal(payload.adminOrders.length, 5);
  assert.equal(payload.adminNotifications.length, 4);
  assert.equal(payload.paymentMethods.length, 6);
  assert.doesNotMatch(csv, /data:image\/(?:jpeg|webp);base64,/);
  assert.doesNotMatch(prototype, /data:image\/(?:jpeg|webp);base64,/);
  for (const partner of payload.partners) {
    assert.equal(partner.imageUrl, '/images/partners/partner-' + String(partner.id).padStart(2, '0') + '.jpg');
    assert.deepEqual([...publicImage(partner.imageUrl).subarray(0, 3)], [0xff, 0xd8, 0xff]);
  }
  assert.ok(payload.reviews.every((review) => payload.partners.some((partner) => partner.imageUrl === review.avatarUrl)));
  assert.equal(payload.customerProfile.avatarUrl, '/images/customers/faisal-dwiki.jpg');
  assert.deepEqual([...publicImage(payload.customerProfile.avatarUrl).subarray(0, 3)], [0xff, 0xd8, 0xff]);
  const hero = readFileSync(new URL('../public/images/temenin-hero.webp', import.meta.url));
  assert.equal(hero.toString('ascii', 0, 4), 'RIFF');
  assert.equal(hero.toString('ascii', 8, 12), 'WEBP');
  assert.equal(Object.hasOwn(payload, 'credentials'), false);
});

test('prototype seed relationships and order totals are consistent', () => {
  const categoryIds = new Set(payload.categories.map((category) => category.id));
  const partnerIds = new Set(payload.partners.map((partner) => partner.id));
  const customerIds = new Set(payload.customers.map((customer) => customer.id));
  const paymentMethodCodes = new Set(payload.paymentMethods.map(([code]) => code));
  const orderIds = new Set([...payload.customerOrders, ...payload.adminOrders].map((order) => order.id));
  for (const partner of payload.partners) assert.ok(partner.cats.every((categoryId) => categoryIds.has(categoryId)));
  for (const order of [...payload.customerOrders, ...payload.adminOrders]) {
    assert.ok(customerIds.has(order.customerId));
    assert.ok(partnerIds.has(order.pid));
    assert.ok(categoryIds.has(order.cat));
    assert.ok(paymentMethodCodes.has(order.pay));
    assert.equal(order.base + order.fee, order.total);
  }
  for (const notification of payload.adminNotifications) assert.ok(orderIds.has(notification.oid));
});

test('demo schema remains inaccessible to application roles', () => {
  assert.match(migration, /REVOKE ALL ON SCHEMA temenin_demo FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin/);
  assert.match(migration, /REVOKE ALL ON ALL TABLES IN SCHEMA temenin_demo FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin/);
  assert.doesNotMatch(migration, /GRANT .* ON (?:SCHEMA|ALL TABLES IN SCHEMA) temenin_demo/);
});

test('admin content migration grants access only through narrow temenin_api views', () => {
  assert.match(adminMigration, /CREATE VIEW temenin_api\.admin_categories/);
  assert.match(adminMigration, /CREATE VIEW temenin_api\.admin_partners/);
  assert.match(adminMigration, /CREATE VIEW temenin_api\.admin_order_details/);
  assert.match(adminMigration, /GRANT UPDATE \(status\) ON temenin_api\.admin_orders TO temenin_admin/);
  assert.match(adminMigration, /REVOKE ALL ON FUNCTION temenin_api\.link_partner_account\(integer, text\)\s+FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer/);
  assert.match(adminMigration, /GRANT EXECUTE ON FUNCTION temenin_api\.link_partner_account\(integer, text\) TO temenin_admin/);
  assert.match(adminMigration, /REVOKE ALL ON FUNCTION temenin_api\.record_order_transaction\(text, text, integer, integer, text, date, bigint\)\s+FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer/);
  assert.match(adminMigration, /GRANT EXECUTE ON FUNCTION temenin_api\.record_order_transaction\(text, text, integer, integer, text, date, bigint\)\s+TO temenin_admin/);
  assert.doesNotMatch(adminMigration, /GRANT[^;]+ON (?:SCHEMA|ALL TABLES IN SCHEMA|temenin_demo)/s);
});

test('consolidated schema and seed use final URL columns', () => {
  assert.match(imageMigration, /image_url text CHECK/);
  assert.match(imageMigration, /avatar_url text CHECK/);
  assert.doesNotMatch(imageMigration, /^\s+total_amount integer/m);
  assert.match(imageMigration, /o\.base_amount \+ o\.service_fee AS total_amount/);
  assert.match(imageMigration, /payment_method text NOT NULL REFERENCES temenin_demo\.payment_methods\(code\)/);
  assert.doesNotMatch(imageMigration, /avatar_data_uri|data:image\//);
  assert.doesNotMatch(seedSql, /avatar_data_uri|data:image\//);
  assert.doesNotMatch(seedSql, /total_amount/);
  assert.match(seedSql, /SELECT setval\(pg_get_serial_sequence/);
  const queries = splitSeedQueries(seedSql);
  assert.equal(queries.length, 12);
  assert.ok(queries.every((query) => /^(?:INSERT|UPDATE|SELECT)\b/.test(query)));
  assert.doesNotMatch(seedSql, /^\\(?:copy|set)\b/m);
});

test('migration set contains only consolidated and reviewed additive files', () => {
  const names = readdirSync(new URL('../db/migrations/', import.meta.url))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  assert.deepEqual(names, [
    '0001_temenin_auth.sql',
    '0002_demo_content.sql',
    '0015_customer_order_submission.sql',
    '0016_customer_order_ambiguous_columns.sql',
    '0017_single_active_customer_order.sql',
    '0018_public_partner_categories.sql',
    '0019_public_partner_review_labels.sql',
    '0020_admin_partner_categories.sql',
    '0021_admin_set_partner_categories.sql',
    '0022_hardening_login_order_upload.sql',
    '0023_legacy_admin_login_wrapper.sql',
    '0024_customer_profile_order_cancel.sql',
  ]);
});
