SET LOCAL ROLE temenin_owner;

CREATE FUNCTION temenin_api.own_customer_profile_photo_keys() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
  SELECT unnest(p.photo_storage_keys)
  FROM temenin_private.customer_profiles p
  JOIN temenin_api.customers c ON c.id = p.customer_id AND c.active
  WHERE p.customer_id = temenin_private.request_subject()
$$;

REVOKE ALL ON FUNCTION temenin_api.own_customer_profile_photo_keys()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.own_customer_profile_photo_keys() TO temenin_customer;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
