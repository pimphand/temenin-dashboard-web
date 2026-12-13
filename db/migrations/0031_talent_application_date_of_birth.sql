SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_private.talent_applications
  ADD COLUMN date_of_birth date;

COMMENT ON COLUMN temenin_private.talent_applications.date_of_birth IS
  'Private birth date supplied on new applications; legacy applications remain NULL rather than receiving an inferred date.';
COMMENT ON COLUMN temenin_private.talent_applications.age IS
  'Age snapshot retained for legacy application records and profile creation; new values are derived from date_of_birth.';

CREATE OR REPLACE VIEW temenin_api.admin_talent_applications WITH (security_barrier = true) AS
SELECT a.id, a.customer_id, c.email, a.full_name, a.phone, a.age, a.height_cm, a.weight_kg,
       a.hobbies, a.ktp_storage_key, a.ktp_mime, a.photo_storage_keys, a.status,
       a.partner_id, a.submitted_at, a.approved_at, a.approval_email_sent_at,
       a.date_of_birth
FROM temenin_private.talent_applications a
JOIN temenin_api.customers c ON c.id = a.customer_id;

DROP FUNCTION temenin_api.submit_talent_application(uuid,text,text,smallint,smallint,smallint,text[],text,text,text[]);

CREATE FUNCTION temenin_api.submit_talent_application(
  p_id uuid,
  p_full_name text,
  p_phone text,
  p_date_of_birth date,
  p_height_cm smallint,
  p_weight_kg smallint,
  p_hobbies text[],
  p_ktp_storage_key text,
  p_ktp_mime text,
  p_photo_storage_keys text[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  customer_id uuid := temenin_private.request_subject();
BEGIN
  IF customer_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM temenin_api.customers c WHERE c.id = customer_id AND c.active
    ) OR p_id IS NULL OR p_full_name IS NULL
    OR length(trim(p_full_name)) NOT BETWEEN 1 AND 120
    OR p_phone IS NULL OR p_phone !~ '^[+][1-9][0-9]{7,14}$'
    OR p_date_of_birth IS NULL
    OR extract(year FROM pg_catalog.age(current_date, p_date_of_birth)) NOT BETWEEN 18 AND 120
    OR p_height_cm IS NULL OR p_height_cm NOT BETWEEN 100 AND 250
    OR p_weight_kg IS NULL OR p_weight_kg NOT BETWEEN 25 AND 300
    OR p_hobbies IS NULL OR cardinality(p_hobbies) NOT BETWEEN 1 AND 12
    OR array_position(p_hobbies, NULL) IS NOT NULL
    OR EXISTS (SELECT 1 FROM unnest(p_hobbies) AS item(hobby) WHERE length(trim(item.hobby)) NOT BETWEEN 1 AND 80)
    OR p_ktp_storage_key IS NULL OR p_ktp_storage_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR p_ktp_mime IS NULL OR p_ktp_mime NOT IN ('image/jpeg', 'image/png', 'image/webp')
    OR p_photo_storage_keys IS NULL OR cardinality(p_photo_storage_keys) NOT BETWEEN 1 AND 3
    OR array_position(p_photo_storage_keys, NULL) IS NOT NULL
    OR array_to_string(p_photo_storage_keys, '|') !~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})([|][0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){0,2}$' THEN
    RAISE EXCEPTION 'invalid talent application' USING ERRCODE = '22023';
  END IF;

  INSERT INTO temenin_private.talent_applications (
    id, customer_id, full_name, phone, age, date_of_birth, height_cm, weight_kg, hobbies,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    p_id, customer_id, trim(p_full_name), p_phone,
    extract(year FROM pg_catalog.age(current_date, p_date_of_birth))::smallint,
    p_date_of_birth, p_height_cm, p_weight_kg, p_hobbies,
    lower(p_ktp_storage_key), p_ktp_mime, p_photo_storage_keys
  );
  RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.submit_talent_application(uuid,text,text,date,smallint,smallint,text[],text,text,text[])
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.submit_talent_application(uuid,text,text,date,smallint,smallint,text[],text,text,text[])
  TO temenin_customer;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
