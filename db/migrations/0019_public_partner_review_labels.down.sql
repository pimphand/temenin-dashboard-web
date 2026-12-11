SET LOCAL ROLE temenin_owner;

-- Removing the appended review_count_label column needs a new view object, so
-- the 0018 definition and its grants are restored here.
DROP VIEW temenin_api.public_partners;

CREATE VIEW temenin_api.public_partners WITH (security_barrier = true) AS
SELECT p.id, p.name, p.image_url, p.rating, p.review_count, p.hourly_price, p.city,
  coalesce(
    array_agg(pc.category_id ORDER BY pc.category_id)
      FILTER (WHERE pc.category_id IS NOT NULL),
    '{}'::text[]
  ) AS category_ids
FROM temenin_demo.partners p
LEFT JOIN temenin_demo.partner_categories pc ON pc.partner_id = p.id
WHERE p.active AND p.verified
GROUP BY p.id, p.name, p.image_url, p.rating, p.review_count, p.hourly_price, p.city;

GRANT SELECT ON temenin_api.public_partners
  TO temenin_anon, temenin_auth, temenin_customer, temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
