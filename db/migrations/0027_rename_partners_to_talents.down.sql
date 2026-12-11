SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_demo.talents RENAME TO partners;

DO $$
DECLARE
  function_oid oid;
  function_definition text;
BEGIN
  FOR function_oid IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'temenin_api'
      AND p.prokind = 'f'
      AND p.prosrc LIKE '%temenin_demo.talents%'
  LOOP
    function_definition := pg_get_functiondef(function_oid);
    EXECUTE replace(function_definition, 'temenin_demo.talents', 'temenin_demo.partners');
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'temenin_api'
      AND p.prokind = 'f'
      AND p.prosrc LIKE '%temenin_demo.talents%'
  ) THEN
    RAISE EXCEPTION 'Database functions still reference temenin_demo.talents';
  END IF;
END;
$$;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
