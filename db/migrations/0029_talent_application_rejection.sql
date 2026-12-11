SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_private.talent_applications
  DROP CONSTRAINT talent_applications_status_check,
  DROP CONSTRAINT talent_applications_check;

ALTER TABLE temenin_private.talent_applications
  ADD CONSTRAINT talent_applications_status_check
    CHECK (status IN ('pending', 'approved', 'rejected')),
  ADD CONSTRAINT talent_applications_state_check CHECK (
    (status = 'pending' AND ktp_storage_key IS NOT NULL AND ktp_mime IS NOT NULL
      AND partner_id IS NULL AND approved_at IS NULL AND approval_email_sent_at IS NULL)
    OR
    (status = 'rejected' AND partner_id IS NULL AND approved_at IS NULL
      AND approval_email_sent_at IS NULL
      AND ((ktp_storage_key IS NULL AND ktp_mime IS NULL)
        OR (ktp_storage_key IS NOT NULL AND ktp_mime IS NOT NULL)))
    OR
    (status = 'approved' AND partner_id IS NOT NULL AND approved_at IS NOT NULL
      AND ((ktp_storage_key IS NULL AND ktp_mime IS NULL)
        OR (ktp_storage_key IS NOT NULL AND ktp_mime IS NOT NULL)))
  );

CREATE FUNCTION temenin_api.reject_talent_application(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  application temenin_private.talent_applications;
BEGIN
  SELECT a.* INTO application
  FROM temenin_private.talent_applications a
  WHERE a.id = p_id
  FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'application_not_found'; END IF;
  IF application.status = 'approved' THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'application_already_approved';
  END IF;

  UPDATE temenin_private.talent_applications
  SET status = 'rejected'
  WHERE id = p_id AND status = 'pending';

  RETURN jsonb_build_object('rejected', true);
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.reject_talent_application(uuid)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.reject_talent_application(uuid) TO temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
