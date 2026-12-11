SET LOCAL ROLE temenin_owner;

DROP VIEW temenin_api.public_talents;
DROP VIEW temenin_api.admin_partners;

CREATE VIEW temenin_api.admin_partners WITH (security_barrier = true) AS
SELECT id, name, image_url, gender, rating, review_count, review_count_label,
       hourly_price, city, distance_km, online, age, languages,
       completed_activities, biography, active, verified
FROM temenin_demo.partners;

REVOKE ALL ON temenin_api.admin_partners
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT, DELETE ON temenin_api.admin_partners TO temenin_admin;
GRANT INSERT (name, image_url, gender, rating, review_count, review_count_label,
  hourly_price, city, distance_km, online, age, languages, completed_activities,
  biography, active, verified) ON temenin_api.admin_partners TO temenin_admin;
GRANT UPDATE (name, image_url, gender, rating, review_count, review_count_label,
  hourly_price, city, distance_km, online, age, languages, completed_activities,
  biography, active, verified) ON temenin_api.admin_partners TO temenin_admin;

ALTER TABLE temenin_demo.partners
  DROP COLUMN gallery_urls,
  DROP COLUMN hobbies,
  DROP COLUMN weight_kg,
  DROP COLUMN height_cm;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
