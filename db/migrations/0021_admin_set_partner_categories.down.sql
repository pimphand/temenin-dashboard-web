SET LOCAL ROLE temenin_owner;

DROP FUNCTION temenin_api.set_partner_categories(integer, text[]);

RESET ROLE;
NOTIFY pgrst, 'reload schema';
