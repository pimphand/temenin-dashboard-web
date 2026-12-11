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

test('production orders use the private talent catalog and reject the retired demo schema', async () => {
  const migration = await readFile(new URL('../db/migrations/0002_demo_content.sql', import.meta.url), 'utf8');
  const cleanup = await readFile(new URL('../db/migrations/0028_remove_demo_schema.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE temenin_api\.orders/);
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
  assert.match(cleanup, /ALTER TABLE temenin_demo\.talents SET SCHEMA temenin_private/);
  assert.match(cleanup, /DROP SCHEMA temenin_demo CASCADE/);
  assert.match(cleanup, /temenin_private\.talent_applications/);
  assert.doesNotMatch(cleanup, /GRANT[^;]+ON (?:SCHEMA|ALL TABLES IN SCHEMA|temenin_demo)/i);
  assert.doesNotMatch(migration, /partner_profiles|provision_partner_profile/);
});

test('customer cancellation policy only permits pending orders and profile updates only grant name', async () => {
  const migration = await readFile(new URL('../db/migrations/0024_customer_profile_order_cancel.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE POLICY production_order_customer_cancel[\s\S]*?USING \(customer_id = temenin_private\.request_subject\(\) AND status = 'menunggu_admin'\)[\s\S]*?WITH CHECK \(customer_id = temenin_private\.request_subject\(\) AND status = 'dibatalkan_customer'\)/);
  assert.match(migration, /CREATE POLICY customer_updates_own_name[\s\S]*?USING \(id = temenin_private\.request_subject\(\) AND active\)[\s\S]*?WITH CHECK \(id = temenin_private\.request_subject\(\) AND active\)/);
  assert.match(migration, /GRANT UPDATE \(name\) ON temenin_api\.customers TO temenin_customer/);
  assert.doesNotMatch(migration, /GRANT UPDATE \([^)]*(email|active|id)/i);
  assert.match(migration, /SELECT id, status, customer_id FROM temenin_api\.orders/);
});

test('talent accounts can only read orders assigned to their own profile', async () => {
  const migration = await readFile(new URL('../db/migrations/0030_talent_order_access.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE FUNCTION temenin_private\.is_talent_customer\(\)[\s\S]*?SECURITY DEFINER[\s\S]*?WHERE pa\.customer_id = temenin_private\.request_subject\(\)/);
  assert.match(migration, /CREATE POLICY production_order_customer_cancel[\s\S]*?NOT temenin_private\.is_talent_customer\(\)[\s\S]*?WITH CHECK[\s\S]*?NOT temenin_private\.is_talent_customer\(\)/);
  assert.match(migration, /CREATE VIEW temenin_api\.own_talent_profile WITH \(security_barrier = true\)[\s\S]*?WHERE pa\.customer_id = temenin_private\.request_subject\(\)/);
  assert.match(migration, /CREATE VIEW temenin_api\.talent_orders WITH \(security_barrier = true\)[\s\S]*?WHERE pa\.customer_id = temenin_private\.request_subject\(\)/);
  assert.match(migration, /GRANT SELECT ON temenin_api\.talent_orders TO temenin_customer/);
  assert.doesNotMatch(migration, /GRANT UPDATE[^;]*ON temenin_api\.talent_orders/i);
  assert.match(migration, /IF EXISTS \([\s\S]*?FROM temenin_private\.partner_accounts pa[\s\S]*?WHERE pa\.customer_id = v_customer_id[\s\S]*?RAISE SQLSTATE 'PT403' USING MESSAGE = 'talent_cannot_order'/);
});
