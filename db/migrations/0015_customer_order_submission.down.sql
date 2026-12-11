BEGIN;
SET LOCAL ROLE temenin_owner;
DROP FUNCTION IF EXISTS temenin_api.create_customer_order(integer, text, date, time, smallint, text, text);
RESET ROLE;
NOTIFY pgrst, 'reload schema';
COMMIT;
