SET LOCAL ROLE temenin_owner;

-- Compatibility wrapper for application builds deployed before 0022: those
-- builds call the single-argument RPC. The wrapper delegates with a fixed
-- source so attempts made by an old build cannot lock the per-source bucket of
-- the new build. Remove this function once every instance runs the new build.
CREATE FUNCTION temenin_api.lookup_admin_password(p_email text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
  SELECT temenin_api.lookup_admin_password(p_email, 'legacy-build')
$$;

REVOKE ALL ON FUNCTION temenin_api.lookup_admin_password(text)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.lookup_admin_password(text) TO temenin_auth;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
