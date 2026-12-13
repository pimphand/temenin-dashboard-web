SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_private.talent_applications
  ADD COLUMN full_address text,
  ADD COLUMN province text,
  ADD COLUMN city text,
  ADD COLUMN district text,
  ADD COLUMN village text,
  ADD COLUMN postal_code text,
  ADD CONSTRAINT talent_applications_address_fields_check CHECK (
    (full_address IS NULL AND province IS NULL AND city IS NULL AND district IS NULL
      AND village IS NULL AND postal_code IS NULL)
    OR
    (full_address IS NOT NULL AND length(trim(full_address)) BETWEEN 1 AND 500
      AND province IS NOT NULL AND length(trim(province)) BETWEEN 1 AND 100
      AND city IS NOT NULL AND length(trim(city)) BETWEEN 1 AND 100
      AND district IS NOT NULL AND length(trim(district)) BETWEEN 1 AND 100
      AND village IS NOT NULL AND length(trim(village)) BETWEEN 1 AND 100
      AND postal_code IS NOT NULL AND postal_code ~ '^[0-9]{5}$')
  );

COMMENT ON COLUMN temenin_private.talent_applications.full_address IS
  'Private street-level address provided by the talent applicant.';
COMMENT ON COLUMN temenin_private.talent_applications.postal_code IS
  'Five-digit postal code used to look up the private administrative area fields.';

CREATE OR REPLACE VIEW temenin_api.admin_talent_applications WITH (security_barrier = true) AS
SELECT a.id, a.customer_id, c.email, a.full_name, a.phone, a.age, a.height_cm, a.weight_kg,
       a.hobbies, a.ktp_storage_key, a.ktp_mime, a.photo_storage_keys, a.status,
       a.partner_id, a.submitted_at, a.approved_at, a.approval_email_sent_at,
       a.date_of_birth, a.full_address, a.province, a.city, a.district, a.village, a.postal_code
FROM temenin_private.talent_applications a
JOIN temenin_api.customers c ON c.id = a.customer_id;

DROP FUNCTION temenin_api.submit_talent_application(uuid,text,text,date,smallint,smallint,text[],text,text,text[]);

CREATE FUNCTION temenin_api.submit_talent_application(
  p_id uuid,
  p_full_name text,
  p_phone text,
  p_full_address text,
  p_province text,
  p_city text,
  p_district text,
  p_village text,
  p_postal_code text,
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
    OR p_full_address IS NULL OR length(trim(p_full_address)) NOT BETWEEN 1 AND 500
    OR p_province IS NULL OR length(trim(p_province)) NOT BETWEEN 1 AND 100
    OR p_city IS NULL OR length(trim(p_city)) NOT BETWEEN 1 AND 100
    OR p_district IS NULL OR length(trim(p_district)) NOT BETWEEN 1 AND 100
    OR p_village IS NULL OR length(trim(p_village)) NOT BETWEEN 1 AND 100
    OR p_postal_code IS NULL OR p_postal_code !~ '^[0-9]{5}$'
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
    full_address, province, city, district, village, postal_code,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    p_id, customer_id, trim(p_full_name), p_phone,
    extract(year FROM pg_catalog.age(current_date, p_date_of_birth))::smallint,
    p_date_of_birth, p_height_cm, p_weight_kg, p_hobbies,
    trim(p_full_address), trim(p_province), trim(p_city), trim(p_district), trim(p_village), p_postal_code,
    lower(p_ktp_storage_key), p_ktp_mime, p_photo_storage_keys
  );
  RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.submit_talent_application(uuid,text,text,text,text,text,text,text,text,date,smallint,smallint,text[],text,text,text[])
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.submit_talent_application(uuid,text,text,text,text,text,text,text,text,date,smallint,smallint,text[],text,text,text[])
  TO temenin_customer;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
