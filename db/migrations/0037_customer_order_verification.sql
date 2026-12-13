SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_private.customer_profiles
  ADD COLUMN verified_at timestamptz;

CREATE FUNCTION temenin_private.invalidate_customer_profile_verification() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF ROW(NEW.full_address, NEW.postal_code, NEW.province, NEW.city, NEW.district, NEW.village,
         NEW.ktp_storage_key, NEW.ktp_mime, NEW.photo_storage_keys)
    IS DISTINCT FROM
     ROW(OLD.full_address, OLD.postal_code, OLD.province, OLD.city, OLD.district, OLD.village,
         OLD.ktp_storage_key, OLD.ktp_mime, OLD.photo_storage_keys) THEN
    NEW.verified_at := NULL;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER customer_profile_verification_guard
  BEFORE UPDATE ON temenin_private.customer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION temenin_private.invalidate_customer_profile_verification();

CREATE FUNCTION temenin_private.invalidate_customer_verification_on_name_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name THEN
    UPDATE temenin_private.customer_profiles
    SET verified_at = NULL
    WHERE customer_id = NEW.id AND verified_at IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER customer_name_verification_guard
  AFTER UPDATE OF name ON temenin_api.customers
  FOR EACH ROW
  EXECUTE FUNCTION temenin_private.invalidate_customer_verification_on_name_change();

REVOKE ALL ON FUNCTION temenin_private.invalidate_customer_profile_verification(),
  temenin_private.invalidate_customer_verification_on_name_change()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;

CREATE VIEW temenin_api.own_customer_profile WITH (security_barrier = true) AS
SELECT c.name, p.full_address, p.postal_code, p.province, p.city, p.district, p.village,
       (p.ktp_storage_key IS NOT NULL) AS has_ktp,
       coalesce(cardinality(p.photo_storage_keys), 0) AS photo_count,
       coalesce(
         p.customer_id IS NOT NULL
         AND length(trim(p.full_address)) BETWEEN 1 AND 500
         AND p.postal_code ~ '^[0-9]{5}$'
         AND length(trim(p.province)) BETWEEN 1 AND 100
         AND length(trim(p.city)) BETWEEN 1 AND 100
         AND length(trim(p.district)) BETWEEN 1 AND 100
         AND length(trim(p.village)) BETWEEN 1 AND 100
         AND p.ktp_storage_key IS NOT NULL
         AND p.ktp_mime IS NOT NULL
         AND cardinality(p.photo_storage_keys) = 3,
         false
       ) AS profile_complete,
       coalesce(p.verified_at IS NOT NULL, false) AS verified,
       p.verified_at
FROM temenin_api.customers c
LEFT JOIN temenin_private.customer_profiles p ON p.customer_id = c.id
WHERE c.id = temenin_private.request_subject() AND c.active;

REVOKE ALL ON temenin_api.own_customer_profile
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.own_customer_profile TO temenin_customer;

CREATE OR REPLACE VIEW temenin_api.admin_customers WITH (security_barrier = true) AS
SELECT c.name, c.email, c.created_at, c.active,
       c.id, c.updated_at, c.deleted_at,
       p.full_address, p.postal_code, p.province, p.city, p.district, p.village,
       (p.ktp_storage_key IS NOT NULL) AS has_ktp,
       coalesce(cardinality(p.photo_storage_keys), 0) AS photo_count,
       coalesce(
         p.customer_id IS NOT NULL
         AND length(trim(p.full_address)) BETWEEN 1 AND 500
         AND p.postal_code ~ '^[0-9]{5}$'
         AND length(trim(p.province)) BETWEEN 1 AND 100
         AND length(trim(p.city)) BETWEEN 1 AND 100
         AND length(trim(p.district)) BETWEEN 1 AND 100
         AND length(trim(p.village)) BETWEEN 1 AND 100
         AND p.ktp_storage_key IS NOT NULL
         AND p.ktp_mime IS NOT NULL
         AND cardinality(p.photo_storage_keys) = 3,
         false
       ) AS profile_complete,
       coalesce(p.verified_at IS NOT NULL, false) AS verified,
       p.verified_at
FROM temenin_api.customers c
LEFT JOIN temenin_private.customer_profiles p ON p.customer_id = c.id;

REVOKE ALL ON temenin_api.admin_customers
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.admin_customers TO temenin_admin;

CREATE FUNCTION temenin_api.submit_customer_profile(
  p_name text,
  p_full_address text,
  p_postal_code text,
  p_province text,
  p_city text,
  p_district text,
  p_village text,
  p_replace_ktp boolean,
  p_ktp_storage_key uuid,
  p_ktp_mime text,
  p_replace_photos boolean,
  p_photo_storage_keys uuid[]
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  v_customer_id uuid := temenin_private.request_subject();
  previous_ktp uuid;
  previous_ktp_mime text;
  previous_photos uuid[];
BEGIN
  IF v_customer_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM temenin_api.customers WHERE id = v_customer_id AND active
    ) THEN
    RAISE SQLSTATE '42501' USING MESSAGE = 'customer_unavailable';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120
    OR p_full_address IS NULL OR length(trim(p_full_address)) NOT BETWEEN 1 AND 500
    OR p_postal_code IS NULL OR p_postal_code !~ '^[0-9]{5}$'
    OR p_province IS NULL OR length(trim(p_province)) NOT BETWEEN 1 AND 100
    OR p_city IS NULL OR length(trim(p_city)) NOT BETWEEN 1 AND 100
    OR p_district IS NULL OR length(trim(p_district)) NOT BETWEEN 1 AND 100
    OR p_village IS NULL OR length(trim(p_village)) NOT BETWEEN 1 AND 100
    OR p_replace_ktp IS NULL OR p_replace_photos IS NULL
    OR (p_replace_ktp AND (p_ktp_storage_key IS NULL OR p_ktp_mime IS NULL
      OR p_ktp_mime NOT IN ('image/jpeg', 'image/png', 'image/webp')))
    OR (NOT p_replace_ktp AND (p_ktp_storage_key IS NOT NULL OR p_ktp_mime IS NOT NULL))
    OR (p_replace_photos AND (p_photo_storage_keys IS NULL OR cardinality(p_photo_storage_keys) <> 3
      OR array_position(p_photo_storage_keys, NULL) IS NOT NULL))
    OR (NOT p_replace_photos AND p_photo_storage_keys IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid customer profile' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM temenin_api.customers WHERE id = v_customer_id FOR UPDATE;
  SELECT ktp_storage_key, ktp_mime, photo_storage_keys
  INTO previous_ktp, previous_ktp_mime, previous_photos
  FROM temenin_private.customer_profiles
  WHERE customer_id = v_customer_id
  FOR UPDATE;

  IF (NOT p_replace_ktp OR NOT p_replace_photos) AND previous_ktp IS NULL THEN
    RAISE EXCEPTION 'customer KTP and three photos are required' USING ERRCODE = '22023';
  END IF;

  UPDATE temenin_api.customers SET name = trim(p_name) WHERE id = v_customer_id;

  INSERT INTO temenin_private.customer_profiles (
    customer_id, full_address, postal_code, province, city, district, village,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    v_customer_id, trim(p_full_address), p_postal_code, trim(p_province), trim(p_city), trim(p_district), trim(p_village),
    CASE WHEN p_replace_ktp THEN p_ktp_storage_key ELSE previous_ktp END,
    CASE WHEN p_replace_ktp THEN p_ktp_mime ELSE previous_ktp_mime END,
    CASE WHEN p_replace_photos THEN p_photo_storage_keys ELSE previous_photos END
  )
  ON CONFLICT (customer_id) DO UPDATE SET
    full_address = EXCLUDED.full_address,
    postal_code = EXCLUDED.postal_code,
    province = EXCLUDED.province,
    city = EXCLUDED.city,
    district = EXCLUDED.district,
    village = EXCLUDED.village,
    ktp_storage_key = CASE WHEN p_replace_ktp THEN EXCLUDED.ktp_storage_key ELSE customer_profiles.ktp_storage_key END,
    ktp_mime = CASE WHEN p_replace_ktp THEN EXCLUDED.ktp_mime ELSE customer_profiles.ktp_mime END,
    photo_storage_keys = CASE WHEN p_replace_photos THEN EXCLUDED.photo_storage_keys ELSE customer_profiles.photo_storage_keys END;

  RETURN jsonb_build_object(
    'old_ktp_storage_key', previous_ktp,
    'old_photo_storage_keys', coalesce(previous_photos, '{}'::uuid[])
  );
END;
$$;

CREATE FUNCTION temenin_api.verify_customer_profile(p_customer_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
BEGIN
  UPDATE temenin_private.customer_profiles p
  SET verified_at = now()
  FROM temenin_api.customers c
  WHERE p.customer_id = p_customer_id AND c.id = p.customer_id AND c.active
    AND length(trim(p.full_address)) BETWEEN 1 AND 500
    AND p.postal_code ~ '^[0-9]{5}$'
    AND length(trim(p.province)) BETWEEN 1 AND 100
    AND length(trim(p.city)) BETWEEN 1 AND 100
    AND length(trim(p.district)) BETWEEN 1 AND 100
    AND length(trim(p.village)) BETWEEN 1 AND 100
    AND p.ktp_storage_key IS NOT NULL AND p.ktp_mime IS NOT NULL
    AND cardinality(p.photo_storage_keys) = 3;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT409' USING MESSAGE = 'customer_profile_incomplete'; END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION temenin_api.admin_customer_profile_files(p_customer_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  files jsonb;
BEGIN
  SELECT jsonb_build_object(
    'ktp_storage_key', p.ktp_storage_key,
    'ktp_mime', p.ktp_mime,
    'photo_storage_keys', p.photo_storage_keys
  ) INTO files
  FROM temenin_private.customer_profiles p
  JOIN temenin_api.customers c ON c.id = p.customer_id
  WHERE p.customer_id = p_customer_id;
  IF files IS NULL THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_profile_not_found'; END IF;
  RETURN files;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.submit_customer_profile(text,text,text,text,text,text,text,boolean,uuid,text,boolean,uuid[]),
  temenin_api.verify_customer_profile(uuid), temenin_api.admin_customer_profile_files(uuid)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.submit_customer_profile(text,text,text,text,text,text,text,boolean,uuid,text,boolean,uuid[])
  TO temenin_customer;
GRANT EXECUTE ON FUNCTION temenin_api.verify_customer_profile(uuid), temenin_api.admin_customer_profile_files(uuid)
  TO temenin_admin;

CREATE OR REPLACE FUNCTION temenin_api.create_customer_order(
  p_partner_id integer,
  p_service_request text,
  p_service_date date,
  p_start_time time,
  p_duration_hours smallint,
  p_meeting_place text,
  p_note text
) RETURNS TABLE(id uuid, status text, created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  v_customer_id uuid := temenin_private.request_subject();
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE SQLSTATE '42501' USING MESSAGE = 'customer_unavailable';
  END IF;

  PERFORM 1 FROM temenin_api.customers c WHERE c.id = v_customer_id AND c.active FOR SHARE;
  IF NOT FOUND THEN RAISE SQLSTATE '42501' USING MESSAGE = 'customer_unavailable'; END IF;

  IF EXISTS (
    SELECT 1 FROM temenin_private.partner_accounts pa
    WHERE pa.customer_id = v_customer_id
  ) THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'talent_cannot_order';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM temenin_private.customer_profiles p
    WHERE p.customer_id = v_customer_id AND p.verified_at IS NOT NULL
      AND length(trim(p.full_address)) BETWEEN 1 AND 500
      AND p.postal_code ~ '^[0-9]{5}$'
      AND length(trim(p.province)) BETWEEN 1 AND 100
      AND length(trim(p.city)) BETWEEN 1 AND 100
      AND length(trim(p.district)) BETWEEN 1 AND 100
      AND length(trim(p.village)) BETWEEN 1 AND 100
      AND p.ktp_storage_key IS NOT NULL AND p.ktp_mime IS NOT NULL
      AND cardinality(p.photo_storage_keys) = 3
    FOR SHARE
  ) THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'customer_profile_unverified';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('customer-order:' || v_customer_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM temenin_api.orders o
    WHERE o.customer_id = v_customer_id
      AND o.status NOT IN ('selesai', 'ditolak_admin', 'dibatalkan_customer')
  ) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_pending';
  END IF;

  IF p_partner_id IS NULL OR p_partner_id < 1
    OR p_service_request IS NULL OR length(trim(p_service_request)) NOT BETWEEN 1 AND 500
    OR p_service_date IS NULL OR p_service_date < current_date
    OR p_start_time IS NULL
    OR p_duration_hours IS NULL OR p_duration_hours NOT BETWEEN 1 AND 24
    OR p_meeting_place IS NULL OR length(trim(p_meeting_place)) NOT BETWEEN 1 AND 500
    OR length(coalesce(p_note, '')) > 2000 THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'invalid_input';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM temenin_api.public_talents t
    WHERE t.id = p_partner_id
  ) THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'partner_unavailable';
  END IF;

  RETURN QUERY
  INSERT INTO temenin_api.orders AS new_order (
    customer_id, partner_id, service_request, service_date, start_time,
    duration_hours, meeting_place, note
  ) VALUES (
    v_customer_id, p_partner_id, trim(p_service_request), p_service_date, p_start_time,
    p_duration_hours, trim(p_meeting_place), coalesce(p_note, '')
  )
  RETURNING new_order.id, new_order.status, new_order.created_at;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.create_customer_order(integer, text, date, time, smallint, text, text)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.create_customer_order(integer, text, date, time, smallint, text, text)
  TO temenin_customer;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
