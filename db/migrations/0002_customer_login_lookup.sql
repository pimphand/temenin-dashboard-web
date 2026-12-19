SET LOCAL ROLE temenin_owner;

CREATE FUNCTION temenin_api.customer_login_exists(p_email text) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'pg_temp'
    AS $$
  SELECT p_email IS NOT NULL AND length(p_email) <= 254 AND EXISTS (
    SELECT 1 FROM temenin_api.customers
    WHERE email = lower(trim(p_email)) AND active
  )
$$;

REVOKE ALL ON FUNCTION temenin_api.customer_login_exists(p_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.customer_login_exists(p_email text) TO temenin_auth;

NOTIFY pgrst, 'reload schema';
