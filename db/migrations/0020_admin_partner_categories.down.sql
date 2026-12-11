SET LOCAL ROLE temenin_owner;

DROP VIEW temenin_api.admin_partner_categories;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
