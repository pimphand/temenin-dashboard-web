SET LOCAL ROLE temenin_owner;

DROP FUNCTION temenin_api.lookup_admin_password(text);

RESET ROLE;
NOTIFY pgrst, 'reload schema';
