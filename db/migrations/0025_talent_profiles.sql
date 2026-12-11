SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_demo.partners
  ADD COLUMN height_cm smallint CHECK (height_cm BETWEEN 100 AND 250),
  ADD COLUMN weight_kg smallint CHECK (weight_kg BETWEEN 25 AND 300),
  ADD COLUMN hobbies text[] NOT NULL DEFAULT '{}' CHECK (
    cardinality(hobbies) <= 12 AND array_position(hobbies, NULL) IS NULL
  ),
  ADD COLUMN gallery_urls text[] NOT NULL DEFAULT '{}' CHECK (
    cardinality(gallery_urls) <= 8
    AND array_position(gallery_urls, NULL) IS NULL
    AND array_to_string(gallery_urls, '|') ~ '^(/images/[A-Za-z0-9/_-]+[.](jpg|webp)([|]/images/[A-Za-z0-9/_-]+[.](jpg|webp))*)?$'
  );

CREATE OR REPLACE VIEW temenin_api.admin_partners WITH (security_barrier = true) AS
SELECT id, name, image_url, gender, rating, review_count, review_count_label,
       hourly_price, city, distance_km, online, age, languages,
       completed_activities, biography, active, verified,
       height_cm, weight_kg, hobbies, gallery_urls
FROM temenin_demo.partners;

GRANT INSERT (height_cm, weight_kg, hobbies, gallery_urls)
  ON temenin_api.admin_partners TO temenin_admin;
GRANT UPDATE (height_cm, weight_kg, hobbies, gallery_urls)
  ON temenin_api.admin_partners TO temenin_admin;

CREATE VIEW temenin_api.public_talents WITH (security_barrier = true) AS
SELECT p.id, p.name, p.image_url, p.height_cm, p.weight_kg, p.hobbies,
       p.gallery_urls, p.rating, p.review_count, p.review_count_label,
       p.hourly_price, p.city,
       coalesce(
         array_agg(pc.category_id ORDER BY pc.category_id)
           FILTER (WHERE pc.category_id IS NOT NULL),
         '{}'::text[]
       ) AS category_ids
FROM temenin_demo.partners p
LEFT JOIN temenin_demo.partner_categories pc ON pc.partner_id = p.id
WHERE p.active AND p.verified
GROUP BY p.id, p.name, p.image_url, p.height_cm, p.weight_kg, p.hobbies,
         p.gallery_urls, p.rating, p.review_count, p.review_count_label,
         p.hourly_price, p.city;

REVOKE ALL ON temenin_api.public_talents
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.public_talents
  TO temenin_anon, temenin_auth, temenin_customer;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
