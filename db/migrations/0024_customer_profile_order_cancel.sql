SET LOCAL ROLE temenin_owner;

CREATE POLICY customer_updates_own_name ON temenin_api.customers
  FOR UPDATE TO temenin_customer
  USING (id = temenin_private.request_subject() AND active)
  WITH CHECK (id = temenin_private.request_subject() AND active);
GRANT UPDATE (name) ON temenin_api.customers TO temenin_customer;

DROP POLICY production_order_customer_cancel ON temenin_api.orders;
CREATE POLICY production_order_customer_cancel ON temenin_api.orders
  FOR UPDATE TO temenin_customer
  USING (customer_id = temenin_private.request_subject() AND status = 'menunggu_admin')
  WITH CHECK (customer_id = temenin_private.request_subject() AND status = 'dibatalkan_customer');

CREATE OR REPLACE VIEW temenin_api.admin_production_orders
  WITH (security_barrier = true, security_invoker = true) AS
SELECT id, status, customer_id FROM temenin_api.orders;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
