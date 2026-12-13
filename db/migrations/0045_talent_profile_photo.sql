SET LOCAL ROLE temenin_owner;

CREATE OR REPLACE VIEW temenin_api.own_talent_profile WITH (security_barrier = true) AS
SELECT pa.partner_id, t.schedule_gap_hours, t.name, t.city, t.hourly_price,
       t.height_cm, t.weight_kg, t.hobbies, t.image_url
FROM temenin_private.partner_accounts pa
JOIN temenin_private.talents t ON t.id = pa.partner_id
WHERE pa.customer_id = temenin_private.request_subject();

CREATE FUNCTION temenin_api.update_own_talent_profile(
  p_name text,
  p_city text,
  p_hourly_price integer,
  p_height_cm smallint,
  p_weight_kg smallint,
  p_hobbies text[],
  p_image_url text
) RETURNS TABLE(name text, city text, hourly_price integer, height_cm smallint, weight_kg smallint, hobbies text[], image_url text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
DECLARE
  v_partner_id integer;
BEGIN
  IF p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120
    OR p_city IS NULL OR length(trim(p_city)) NOT BETWEEN 1 AND 120
    OR p_hourly_price IS NULL OR p_hourly_price NOT BETWEEN 50000 AND 2147483647
    OR (p_height_cm IS NOT NULL AND p_height_cm NOT BETWEEN 100 AND 250)
    OR (p_weight_kg IS NOT NULL AND p_weight_kg NOT BETWEEN 25 AND 300)
    OR p_hobbies IS NULL OR cardinality(p_hobbies) > 12
    OR array_position(p_hobbies, NULL) IS NOT NULL
    OR (p_image_url IS NOT NULL AND p_image_url !~ '^/images/partners/uploads/[a-f0-9]{48}[.](jpg|webp)$')
    OR EXISTS (
      SELECT 1 FROM unnest(p_hobbies) AS item(hobby)
      WHERE length(trim(item.hobby)) NOT BETWEEN 1 AND 80
    ) THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'invalid_talent_profile';
  END IF;

  SELECT pa.partner_id INTO v_partner_id
  FROM temenin_private.partner_accounts pa
  WHERE pa.customer_id = temenin_private.request_subject();
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'talent_profile_not_found';
  END IF;

  RETURN QUERY
  UPDATE temenin_private.talents t
  SET name = trim(p_name),
      city = trim(p_city),
      hourly_price = p_hourly_price,
      height_cm = p_height_cm,
      weight_kg = p_weight_kg,
      hobbies = p_hobbies,
      image_url = coalesce(p_image_url, t.image_url)
  WHERE t.id = v_partner_id
  RETURNING t.name, t.city, t.hourly_price, t.height_cm, t.weight_kg, t.hobbies, t.image_url;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.update_own_talent_profile(text, text, integer, smallint, smallint, text[], text)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.update_own_talent_profile(text, text, integer, smallint, smallint, text[], text)
  TO temenin_customer;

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
      SELECT ARRAY[p.image_url]::text[]
      WHERE p.image_url ~ '^/images/partners/uploads/[a-f0-9]{48}[.](jpg|webp)$'
    ),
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

RESET ROLE;
NOTIFY pgrst, 'reload schema';
