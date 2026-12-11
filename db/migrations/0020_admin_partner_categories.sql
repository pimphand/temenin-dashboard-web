SET LOCAL ROLE temenin_owner;

-- Expose the partner -> service category mapping so the admin catalog can show
-- which categories each partner serves. admin_partners stays updatable; this
-- companion view is read-only for admins.
CREATE VIEW temenin_api.admin_partner_categories WITH (security_barrier = true) AS
SELECT pc.partner_id, pc.category_id, c.name AS category_name,
       c.color, c.foreground, c.display_order
FROM temenin_demo.partner_categories pc
JOIN temenin_demo.categories c ON c.id = pc.category_id;

REVOKE ALL ON temenin_api.admin_partner_categories
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.admin_partner_categories TO temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
