SET LOCAL ROLE temenin_owner;

CREATE VIEW temenin_api.admin_customers WITH (security_barrier = true) AS
SELECT name, email, created_at, active
FROM temenin_api.customers;

REVOKE ALL ON temenin_api.admin_customers
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.admin_customers TO temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
