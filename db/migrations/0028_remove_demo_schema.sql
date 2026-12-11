SET LOCAL ROLE temenin_owner;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM temenin_api.orders)
    OR EXISTS (SELECT 1 FROM temenin_private.partner_accounts)
    OR EXISTS (SELECT 1 FROM temenin_private.order_transactions)
    OR EXISTS (SELECT 1 FROM temenin_private.talent_applications)
    OR EXISTS (SELECT 1 FROM temenin_demo.talents)
    OR EXISTS (SELECT 1 FROM temenin_demo.categories)
    OR EXISTS (SELECT 1 FROM temenin_demo.partner_categories) THEN
    RAISE EXCEPTION 'Cannot remove the prototype schema while catalog or production records exist; review and migrate real data first';
  END IF;
END;
$$;

ALTER TABLE temenin_demo.categories SET SCHEMA temenin_private;
ALTER TABLE temenin_demo.talents SET SCHEMA temenin_private;
ALTER TABLE temenin_demo.partner_categories SET SCHEMA temenin_private;

DO $$
DECLARE
  function_oid oid;
  function_definition text;
  talent_sequence regclass;
  sequence_schema text;
BEGIN
  talent_sequence := pg_get_serial_sequence('temenin_private.talents', 'id')::regclass;
  IF talent_sequence IS NULL THEN
    RAISE EXCEPTION 'Production talent identity sequence is missing';
  END IF;

  SELECT n.nspname INTO sequence_schema
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.oid = talent_sequence;
  IF sequence_schema <> 'temenin_private' THEN
    EXECUTE format('ALTER SEQUENCE %s SET SCHEMA temenin_private', talent_sequence);
  END IF;
  PERFORM setval(pg_get_serial_sequence('temenin_private.talents', 'id'), 1, false);

  FOR function_oid IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('temenin_api', 'temenin_private')
      AND p.prokind = 'f'
      AND (p.prosrc LIKE '%temenin_demo%' OR p.proconfig::text LIKE '%temenin_demo%')
  LOOP
    function_definition := pg_get_functiondef(function_oid);
    function_definition := replace(function_definition, 'temenin_demo.', 'temenin_private.');
    function_definition := replace(function_definition, ', temenin_demo', '');
    function_definition := replace(function_definition, 'temenin_demo, ', '');
    function_definition := replace(function_definition, ', ' || quote_literal('temenin_demo'), '');
    function_definition := replace(function_definition, quote_literal('temenin_demo') || ', ', '');
    EXECUTE function_definition;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('temenin_api', 'temenin_private')
      AND p.prokind = 'f'
      AND pg_get_functiondef(p.oid) LIKE '%temenin_demo%'
  ) THEN
    RAISE EXCEPTION 'Database functions still reference temenin_demo';
  END IF;
END;
$$;

REVOKE ALL ON temenin_private.categories, temenin_private.talents,
  temenin_private.partner_categories
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
REVOKE ALL ON temenin_api.admin_orders, temenin_api.admin_order_details
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
DROP VIEW temenin_api.admin_orders, temenin_api.admin_order_details;

DROP SCHEMA temenin_demo CASCADE;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
