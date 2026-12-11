SET LOCAL ROLE temenin_owner;

-- Removing the appended category_ids column needs a new view object, so the
-- previous definition and its grants are restored here.
DROP VIEW temenin_api.public_partners;

CREATE VIEW temenin_api.public_partners WITH (security_barrier = true) AS
SELECT id, name, image_url, rating, review_count, hourly_price, city
FROM temenin_demo.partners
WHERE active AND verified;

GRANT SELECT ON temenin_api.public_partners
  TO temenin_anon, temenin_auth, temenin_customer, temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
