SET LOCAL ROLE temenin_owner;

-- Expose the stored review count label next to the numeric review count so
-- partner cards can show labels such as "1.2K ulasan". Existing columns keep
-- their order and type; review_count_label is appended.
CREATE OR REPLACE VIEW temenin_api.public_partners WITH (security_barrier = true) AS
SELECT p.id, p.name, p.image_url, p.rating, p.review_count, p.hourly_price, p.city,
  coalesce(
    array_agg(pc.category_id ORDER BY pc.category_id)
      FILTER (WHERE pc.category_id IS NOT NULL),
    '{}'::text[]
  ) AS category_ids,
  p.review_count_label
FROM temenin_demo.partners p
LEFT JOIN temenin_demo.partner_categories pc ON pc.partner_id = p.id
WHERE p.active AND p.verified
GROUP BY p.id, p.name, p.image_url, p.rating, p.review_count, p.hourly_price, p.city,
  p.review_count_label;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
