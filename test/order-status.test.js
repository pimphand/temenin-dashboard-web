import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { adminOrderStatuses, filterOrders, finalOrderStatuses, isFinalOrderStatus, orderStatusLabels, validAdminOrderStatus } from '../src/lib/order-status.js';

test('admin can choose workflow statuses but not customer cancellation', () => {
  assert.deepEqual(adminOrderStatuses, ['menunggu_admin', 'dikonfirmasi_admin', 'berjalan', 'selesai', 'ditolak_admin']);
  assert.equal(validAdminOrderStatus('ditolak_admin'), true);
  assert.equal(validAdminOrderStatus('dibatalkan_customer'), false);
});

test('completed, rejected, and customer-canceled orders are final', () => {
  assert.deepEqual(finalOrderStatuses, ['selesai', 'ditolak_admin', 'dibatalkan_customer']);
  for (const status of finalOrderStatuses) assert.equal(isFinalOrderStatus(status), true);
  assert.equal(isFinalOrderStatus('berjalan'), false);
  assert.equal(orderStatusLabels.dibatalkan_customer, 'Dibatalkan customer');
});

test('order filters combine status and case-insensitive text over production order fields', () => {
  const orders = [
    { id: 'a', status: 'menunggu_admin', customer_name: 'Rani', partner_name: 'Mitra Satu', service_request: 'Teman Olahraga' },
    { id: 'b', status: 'berjalan', customer_name: 'Budi', partner_name: 'Mitra Dua', service_request: 'Teman Makan' },
  ];
  assert.deepEqual(filterOrders(orders, '  olahraga ', 'menunggu_admin'), [orders[0]]);
  assert.deepEqual(filterOrders(orders, 'MITRA', 'berjalan'), [orders[1]]);
  assert.deepEqual(filterOrders(orders, 'tidak ada', ''), []);
});

test('the database order guard blocks every non-final order status', async () => {
  const migration = await readFile(new URL('../db/migrations/0017_single_active_customer_order.sql', import.meta.url), 'utf8');
  const guard = /IF EXISTS \(\s*SELECT 1 FROM temenin_api\.orders o\s+WHERE o\.customer_id = v_customer_id\s+AND o\.status NOT IN \(([^)]+)\)\s*\) THEN\s*RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_pending'/s.exec(migration);
  assert.ok(guard, 'create_customer_order must reject a customer who still has an active order');
  const bypass = [...guard[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]).sort();
  assert.deepEqual(
    bypass,
    [...finalOrderStatuses].sort(),
    'only final statuses may bypass the active-order guard',
  );
});

test('production orders share catalog partners while prototype orders remain isolated', async () => {
  const migration = await readFile(new URL('../db/migrations/0002_demo_content.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE temenin_api\.orders/);
  assert.match(migration, /CREATE TABLE temenin_demo\.orders/);
  assert.match(migration, /customer_id uuid NOT NULL REFERENCES temenin_api\.customers/);
  assert.match(migration, /partner_id integer NOT NULL REFERENCES temenin_demo\.partners\(id\)/);
  assert.match(migration, /CREATE POLICY production_order_customer_read .*?customer_id = temenin_private\.request_subject\(\)/s);
  assert.match(migration, /CREATE POLICY production_order_customer_cancel .*?status = 'dibatalkan_customer'/s);
  assert.match(migration, /CREATE INDEX production_orders_created_idx ON temenin_api\.orders \(created_at DESC\)/);
  assert.match(migration, /CREATE INDEX order_transactions_partner ON temenin_private\.order_transactions \(partner_id, id DESC\)/);
  assert.match(migration, /'ditolak_admin',\s*'dibatalkan_customer'/);
  assert.match(migration, /OLD\.status IN \('selesai', 'ditolak_admin', 'dibatalkan_customer'\)/);
  assert.match(migration, /RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_status_locked'/);
  assert.match(migration, /CREATE VIEW temenin_api\.customer_orders WITH \(security_barrier = true\)[\s\S]*?WHERE o\.customer_id = temenin_private\.request_subject\(\)/);
  assert.doesNotMatch(migration, /GRANT[^;]+ON (?:SCHEMA|ALL TABLES IN SCHEMA|temenin_demo)/i);
  assert.doesNotMatch(migration, /partner_profiles|provision_partner_profile/);
});
