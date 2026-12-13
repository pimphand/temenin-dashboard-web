SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_api.customers
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN deleted_at timestamptz;

CREATE FUNCTION temenin_private.touch_customer_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION temenin_private.touch_customer_updated_at()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;

CREATE TRIGGER customer_updated_at
  BEFORE UPDATE ON temenin_api.customers
  FOR EACH ROW
  EXECUTE FUNCTION temenin_private.touch_customer_updated_at();

CREATE TABLE temenin_private.customer_profiles (
  customer_id uuid PRIMARY KEY REFERENCES temenin_api.customers(id) ON DELETE CASCADE,
  full_address text NOT NULL CHECK (length(trim(full_address)) BETWEEN 1 AND 500),
  postal_code text NOT NULL CHECK (postal_code ~ '^[0-9]{5}$'),
  province text NOT NULL CHECK (length(trim(province)) BETWEEN 1 AND 100),
  city text NOT NULL CHECK (length(trim(city)) BETWEEN 1 AND 100),
  district text NOT NULL CHECK (length(trim(district)) BETWEEN 1 AND 100),
  village text NOT NULL CHECK (length(trim(village)) BETWEEN 1 AND 100),
  ktp_storage_key uuid NOT NULL,
  ktp_mime text NOT NULL CHECK (ktp_mime IN ('image/jpeg', 'image/png', 'image/webp')),
  photo_storage_keys uuid[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(photo_storage_keys) = 3
    AND array_position(photo_storage_keys, NULL) IS NULL)
);

REVOKE ALL ON temenin_private.customer_profiles
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;

CREATE OR REPLACE VIEW temenin_api.admin_customers WITH (security_barrier = true) AS
SELECT c.name, c.email, c.created_at, c.active,
       c.id, c.updated_at, c.deleted_at,
       p.full_address, p.postal_code, p.province, p.city, p.district, p.village,
       (p.ktp_storage_key IS NOT NULL) AS has_ktp,
       coalesce(cardinality(p.photo_storage_keys), 0) AS photo_count
FROM temenin_api.customers c
LEFT JOIN temenin_private.customer_profiles p ON p.customer_id = c.id;

REVOKE ALL ON temenin_api.admin_customers
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.admin_customers TO temenin_admin;

CREATE FUNCTION temenin_api.admin_update_customer(
  p_customer_id uuid,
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
  previous_ktp uuid;
  previous_ktp_mime text;
  previous_photos uuid[];
BEGIN
  IF p_customer_id IS NULL OR p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120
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

  PERFORM 1
  FROM temenin_api.customers
  WHERE id = p_customer_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_not_found'; END IF;

  IF (NOT p_replace_ktp OR NOT p_replace_photos) AND NOT EXISTS (
      SELECT 1 FROM temenin_private.customer_profiles WHERE customer_id = p_customer_id
    ) THEN
    RAISE EXCEPTION 'customer KTP and three photos are required' USING ERRCODE = '22023';
  END IF;

  SELECT ktp_storage_key, ktp_mime, photo_storage_keys
  INTO previous_ktp, previous_ktp_mime, previous_photos
  FROM temenin_private.customer_profiles
  WHERE customer_id = p_customer_id;

  UPDATE temenin_api.customers SET name = trim(p_name) WHERE id = p_customer_id;

  INSERT INTO temenin_private.customer_profiles (
    customer_id, full_address, postal_code, province, city, district, village,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    p_customer_id, trim(p_full_address), p_postal_code, trim(p_province), trim(p_city), trim(p_district), trim(p_village),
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
    photo_storage_keys = CASE WHEN p_replace_photos THEN EXCLUDED.photo_storage_keys ELSE customer_profiles.photo_storage_keys END,
    updated_at = now();

  RETURN jsonb_build_object(
    'old_ktp_storage_key', previous_ktp,
    'old_photo_storage_keys', coalesce(previous_photos, '{}'::uuid[])
  );
END;
$$;

CREATE FUNCTION temenin_api.soft_delete_customer(p_customer_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
BEGIN
  UPDATE temenin_api.customers
  SET active = false, deleted_at = now()
  WHERE id = p_customer_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_not_found'; END IF;

  UPDATE temenin_private.sessions
  SET revoked_at = now()
  WHERE role = 'customer' AND customer_id = p_customer_id AND revoked_at IS NULL;
  RETURN true;
END;
$$;

CREATE FUNCTION temenin_api.restore_customer(p_customer_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, pg_temp
AS $$
BEGIN
  UPDATE temenin_api.customers
  SET active = true, deleted_at = NULL
  WHERE id = p_customer_id AND deleted_at IS NOT NULL;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM temenin_api.customers WHERE id = p_customer_id) THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'customer_not_deleted';
    END IF;
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_not_found';
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.admin_update_customer(uuid,text,text,text,text,text,text,text,boolean,uuid,text,boolean,uuid[]),
  temenin_api.soft_delete_customer(uuid), temenin_api.restore_customer(uuid)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.admin_update_customer(uuid,text,text,text,text,text,text,text,boolean,uuid,text,boolean,uuid[]),
  temenin_api.soft_delete_customer(uuid), temenin_api.restore_customer(uuid)
  TO temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
