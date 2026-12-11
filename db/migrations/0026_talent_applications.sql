SET LOCAL ROLE temenin_owner;

CREATE TABLE temenin_private.talent_applications (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL UNIQUE REFERENCES temenin_api.customers(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 120),
  phone text NOT NULL CHECK (phone ~ '^[+][1-9][0-9]{7,14}$'),
  age smallint NOT NULL CHECK (age BETWEEN 18 AND 120),
  height_cm smallint NOT NULL CHECK (height_cm BETWEEN 100 AND 250),
  weight_kg smallint NOT NULL CHECK (weight_kg BETWEEN 25 AND 300),
  hobbies text[] NOT NULL CHECK (
    cardinality(hobbies) BETWEEN 1 AND 12 AND array_position(hobbies, NULL) IS NULL
  ),
  ktp_storage_key text,
  ktp_mime text CHECK (ktp_mime IS NULL OR ktp_mime IN ('image/jpeg', 'image/png', 'image/webp')),
  photo_storage_keys text[] NOT NULL CHECK (
    cardinality(photo_storage_keys) BETWEEN 1 AND 3
    AND array_position(photo_storage_keys, NULL) IS NULL
    AND array_to_string(photo_storage_keys, '|') ~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})([|][0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){0,2}$'
  ),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  partner_id integer UNIQUE REFERENCES temenin_demo.partners(id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  approval_email_sent_at timestamptz,
  CHECK (
    (status = 'pending' AND ktp_storage_key IS NOT NULL AND ktp_mime IS NOT NULL
      AND partner_id IS NULL AND approved_at IS NULL AND approval_email_sent_at IS NULL)
    OR
    (status = 'approved' AND partner_id IS NOT NULL AND approved_at IS NOT NULL
      AND ((ktp_storage_key IS NULL AND ktp_mime IS NULL)
        OR (ktp_storage_key IS NOT NULL AND ktp_mime IS NOT NULL)))
  ),
  CHECK (ktp_storage_key IS NULL OR ktp_storage_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
);

CREATE VIEW temenin_api.own_talent_applications WITH (security_barrier = true) AS
SELECT a.id, a.status, a.submitted_at, a.approved_at, a.partner_id,
       coalesce(p.active AND p.verified, false) AS profile_ready
FROM temenin_private.talent_applications a
LEFT JOIN temenin_demo.partners p ON p.id = a.partner_id
WHERE a.customer_id = temenin_private.request_subject();

CREATE VIEW temenin_api.admin_talent_applications WITH (security_barrier = true) AS
SELECT a.id, a.customer_id, c.email, a.full_name, a.phone, a.age, a.height_cm, a.weight_kg,
       a.hobbies, a.ktp_storage_key, a.ktp_mime, a.photo_storage_keys, a.status,
       a.partner_id, a.submitted_at, a.approved_at, a.approval_email_sent_at
FROM temenin_private.talent_applications a
JOIN temenin_api.customers c ON c.id = a.customer_id;

REVOKE ALL ON temenin_api.own_talent_applications, temenin_api.admin_talent_applications
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.own_talent_applications TO temenin_customer;
GRANT SELECT ON temenin_api.admin_talent_applications TO temenin_admin;

CREATE FUNCTION temenin_api.submit_talent_application(
  p_id uuid,
  p_full_name text,
  p_phone text,
  p_age smallint,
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
    OR p_age IS NULL OR p_age NOT BETWEEN 18 AND 120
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
    id, customer_id, full_name, phone, age, height_cm, weight_kg, hobbies,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    p_id, customer_id, trim(p_full_name), p_phone, p_age, p_height_cm, p_weight_kg, p_hobbies,
    lower(p_ktp_storage_key), p_ktp_mime, p_photo_storage_keys
  );
  RETURN p_id;
END;
$$;

CREATE FUNCTION temenin_api.approve_talent_application(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, temenin_demo, pg_temp
AS $$
DECLARE
  application temenin_private.talent_applications;
  application_email text;
  new_partner_id integer;
  photo_urls text[];
BEGIN
  SELECT a.* INTO application
  FROM temenin_private.talent_applications a
  JOIN temenin_api.customers c ON c.id = a.customer_id
  WHERE a.id = p_id
  FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'application_not_found'; END IF;

  SELECT c.email INTO application_email
  FROM temenin_api.customers c
  WHERE c.id = application.customer_id;

  IF application.status = 'approved' THEN
    RETURN jsonb_build_object(
      'email', application_email, 'full_name', application.full_name,
      'partner_id', application.partner_id, 'email_sent', application.approval_email_sent_at IS NOT NULL,
      'ktp_storage_key', application.ktp_storage_key
    );
  END IF;

  IF EXISTS (SELECT 1 FROM temenin_private.partner_accounts WHERE customer_id = application.customer_id) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'customer_already_linked';
  END IF;

  INSERT INTO temenin_demo.partners (
    name, image_url, gender, rating, review_count, review_count_label, hourly_price,
    city, distance_km, online, age, languages, completed_activities, biography,
    active, verified, height_cm, weight_kg, hobbies, gallery_urls
  ) VALUES (
    application.full_name, NULL, 'Belum diisi', 0, 0, '0 ulasan', 1,
    'Belum diisi', 0, false, application.age, 'Belum diisi', 0,
    'Profil talent sedang dilengkapi oleh admin.', false, false,
    application.height_cm, application.weight_kg, application.hobbies, '{}'
  ) RETURNING id INTO new_partner_id;

  SELECT array_agg(format('/images/talents/%s/%s/%s.webp', new_partner_id, application.id, item.storage_key) ORDER BY item.position)
  INTO photo_urls
  FROM unnest(application.photo_storage_keys) WITH ORDINALITY AS item(storage_key, position);

  UPDATE temenin_demo.partners
  SET image_url = photo_urls[1], gallery_urls = photo_urls
  WHERE id = new_partner_id;
  PERFORM temenin_api.link_partner_account(new_partner_id, application_email);

  UPDATE temenin_private.talent_applications
  SET status = 'approved', partner_id = new_partner_id, approved_at = now()
  WHERE id = application.id;

  RETURN jsonb_build_object(
    'email', application_email, 'full_name', application.full_name,
    'partner_id', new_partner_id, 'email_sent', false,
    'ktp_storage_key', application.ktp_storage_key
  );
END;
$$;

CREATE FUNCTION temenin_api.clear_talent_application_ktp(p_id uuid, p_storage_key text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
  UPDATE temenin_private.talent_applications
  SET ktp_storage_key = NULL, ktp_mime = NULL
  WHERE id = p_id AND status = 'approved' AND ktp_storage_key = p_storage_key
  RETURNING true
$$;

CREATE FUNCTION temenin_api.mark_talent_application_email_sent(p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
  UPDATE temenin_private.talent_applications
  SET approval_email_sent_at = coalesce(approval_email_sent_at, now())
  WHERE id = p_id AND status = 'approved'
$$;

REVOKE ALL ON FUNCTION temenin_api.submit_talent_application(uuid,text,text,smallint,smallint,smallint,text[],text,text,text[])
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.submit_talent_application(uuid,text,text,smallint,smallint,smallint,text[],text,text,text[])
  TO temenin_customer;
REVOKE ALL ON FUNCTION temenin_api.approve_talent_application(uuid), temenin_api.mark_talent_application_email_sent(uuid), temenin_api.clear_talent_application_ktp(uuid,text)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.approve_talent_application(uuid), temenin_api.mark_talent_application_email_sent(uuid), temenin_api.clear_talent_application_ktp(uuid,text)
  TO temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
