SET LOCAL ROLE temenin_owner;

UPDATE temenin_private.talents AS t
SET city = coalesce(nullif(btrim(approved.city), ''), t.city)
FROM (
  SELECT DISTINCT ON (partner_id) partner_id, city
  FROM temenin_private.talent_applications
  WHERE status = 'approved' AND partner_id IS NOT NULL
  ORDER BY partner_id, approved_at DESC, submitted_at DESC
) AS approved
WHERE t.id = approved.partner_id
  AND lower(btrim(t.city)) IN ('', 'belum diisi');

UPDATE temenin_private.talents
SET hourly_price = 75000
WHERE hourly_price = 1;

CREATE OR REPLACE FUNCTION temenin_api.approve_talent_application(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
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

  INSERT INTO temenin_private.talents (
    name, image_url, gender, rating, review_count, review_count_label, hourly_price,
    city, distance_km, online, age, languages, completed_activities, biography,
    active, verified, height_cm, weight_kg, hobbies, gallery_urls
  ) VALUES (
    application.full_name, NULL, 'Belum diisi', 0, 0, '0 ulasan', 75000,
    application.city, 0, false, application.age, 'Belum diisi', 0,
    'Profil talent sedang dilengkapi oleh admin.', false, false,
    application.height_cm, application.weight_kg, application.hobbies, '{}'
  ) RETURNING id INTO new_partner_id;

  SELECT array_agg(
    format('/images/talents/%s/%s/%s.webp', new_partner_id, application.id, item.storage_key)
    ORDER BY item.position
  )
  INTO photo_urls
  FROM unnest(application.photo_storage_keys) WITH ORDINALITY AS item(storage_key, position);

  UPDATE temenin_private.talents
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

CREATE OR REPLACE VIEW temenin_api.public_talents WITH (security_barrier = true) AS
SELECT p.id, p.name, public_photos.urls[1] AS image_url,
       p.height_cm, p.weight_kg, p.hobbies,
       coalesce(public_photos.urls, '{}'::text[]) AS gallery_urls,
       p.rating, p.review_count, p.review_count_label,
       p.hourly_price, p.city,
       coalesce(
         array_agg(pc.category_id ORDER BY pc.category_id)
           FILTER (WHERE pc.category_id IS NOT NULL),
         '{}'::text[]
       ) AS category_ids,
       p.uuid
FROM temenin_private.talents p
LEFT JOIN LATERAL (
  SELECT coalesce(
    (
      SELECT array_agg(
        format('/images/talents/%s/%s/%s.webp', p.id, approved.id, photo.storage_key)
        ORDER BY photo.position
      )
      FROM (
        SELECT a.id, a.photo_storage_keys
        FROM temenin_private.talent_applications a
        WHERE a.partner_id = p.id AND a.status = 'approved'
        ORDER BY a.approved_at DESC, a.submitted_at DESC
        LIMIT 1
      ) approved
      CROSS JOIN LATERAL unnest(approved.photo_storage_keys)
        WITH ORDINALITY AS photo(storage_key, position)
    ),
    (
      SELECT array_agg(photo.url ORDER BY photo.position)
      FROM unnest(ARRAY[p.image_url] || coalesce(p.gallery_urls, '{}'::text[]))
        WITH ORDINALITY AS photo(url, position)
      WHERE photo.url ~ '^/images/partners/(partner-(0[1-9]|1[0-2])[.]jpg|uploads/[a-f0-9]{48}[.](jpg|webp))$'
    )
  ) AS urls
) AS public_photos ON true
LEFT JOIN temenin_private.partner_categories pc ON pc.partner_id = p.id
WHERE p.active AND p.verified
  AND nullif(btrim(p.city), '') IS NOT NULL
  AND lower(btrim(p.city)) <> 'belum diisi'
  AND p.hourly_price >= 50000
  AND public_photos.urls[1] IS NOT NULL
GROUP BY p.id, p.name, public_photos.urls, p.height_cm, p.weight_kg, p.hobbies,
         p.rating, p.review_count, p.review_count_label, p.hourly_price,
         p.city, p.uuid;

CREATE OR REPLACE VIEW temenin_api.public_partners WITH (security_barrier = true) AS
SELECT id, name, image_url, rating, review_count, hourly_price, city,
       category_ids, review_count_label, uuid
FROM temenin_api.public_talents;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
