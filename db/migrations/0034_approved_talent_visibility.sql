SET LOCAL ROLE temenin_owner;

CREATE FUNCTION temenin_private.activate_approved_talent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE temenin_demo.talents
    SET active = true, verified = true
    WHERE id = NEW.partner_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION temenin_private.activate_approved_talent()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;

CREATE TRIGGER talent_application_approval_activates_profile
  AFTER UPDATE OF status ON temenin_private.talent_applications
  FOR EACH ROW
  EXECUTE FUNCTION temenin_private.activate_approved_talent();

RESET ROLE;
