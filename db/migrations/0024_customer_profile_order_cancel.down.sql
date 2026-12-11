SET LOCAL ROLE temenin_owner;

DROP POLICY customer_updates_own_name ON temenin_api.customers;
REVOKE UPDATE (name) ON temenin_api.customers FROM temenin_customer;

DROP POLICY production_order_customer_cancel ON temenin_api.orders;
CREATE POLICY production_order_customer_cancel ON temenin_api.orders
  FOR UPDATE TO temenin_customer
  USING (customer_id = temenin_private.request_subject()
    AND status NOT IN ('selesai', 'ditolak_admin', 'dibatalkan_customer'))
  WITH CHECK (customer_id = temenin_private.request_subject() AND status = 'dibatalkan_customer');

DROP VIEW temenin_api.admin_production_orders;
CREATE VIEW temenin_api.admin_production_orders
  WITH (security_barrier = true, security_invoker = true) AS
SELECT id, status FROM temenin_api.orders;
GRANT SELECT ON temenin_api.admin_production_orders TO temenin_admin;
GRANT UPDATE (status) ON temenin_api.admin_production_orders TO temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
