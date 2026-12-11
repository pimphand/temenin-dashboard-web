SET LOCAL ROLE temenin_owner;

-- Expose each public partner's service categories so the customer page can
-- filter the partner cards. Existing columns keep their order and type;
-- category_ids is appended at the end of the view.
CREATE OR REPLACE VIEW temenin_api.public_partners WITH (security_barrier = true) AS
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

RESET ROLE;
NOTIFY pgrst, 'reload schema';
