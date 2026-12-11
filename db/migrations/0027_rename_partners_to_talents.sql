SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_demo.partners RENAME TO talents;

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
      AND p.prosrc LIKE '%temenin_demo.partners%'
  LOOP
    function_definition := pg_get_functiondef(function_oid);
    EXECUTE replace(function_definition, 'temenin_demo.partners', 'temenin_demo.talents');
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'temenin_api'
      AND p.prokind = 'f'
      AND p.prosrc LIKE '%temenin_demo.partners%'
  ) THEN
    RAISE EXCEPTION 'Database functions still reference temenin_demo.partners';
  END IF;
END;
$$;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
