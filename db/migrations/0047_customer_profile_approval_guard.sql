SET LOCAL ROLE temenin_owner;

DROP TRIGGER customer_profile_verification_guard ON temenin_private.customer_profiles;
DROP TRIGGER customer_name_verification_guard ON temenin_api.customers;
DROP FUNCTION temenin_private.invalidate_customer_profile_verification();
DROP FUNCTION temenin_private.invalidate_customer_verification_on_name_change();

CREATE FUNCTION temenin_private.touch_customer_profile_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION temenin_private.touch_customer_profile_updated_at()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;

CREATE TRIGGER customer_profile_updated_at
  BEFORE UPDATE ON temenin_private.customer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION temenin_private.touch_customer_profile_updated_at();

CREATE FUNCTION temenin_private.guard_verified_customer_ktp() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF OLD.verified_at IS NOT NULL
    AND ROW(NEW.ktp_storage_key, NEW.ktp_mime)
      IS DISTINCT FROM ROW(OLD.ktp_storage_key, OLD.ktp_mime) THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'customer_ktp_locked';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION temenin_private.guard_verified_customer_ktp()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;

CREATE TRIGGER customer_profile_verified_ktp_guard
  BEFORE UPDATE ON temenin_private.customer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION temenin_private.guard_verified_customer_ktp();

RESET ROLE;
