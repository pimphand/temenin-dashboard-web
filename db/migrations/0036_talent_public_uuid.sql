SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_private.talents
  ADD COLUMN IF NOT EXISTS uuid uuid DEFAULT gen_random_uuid();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'temenin_private.talents'::regclass
      AND attname = 'uuid'
      AND atttypid = 'uuid'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'temenin_private.talents.uuid must have type uuid';
  END IF;
END;
$$;

UPDATE temenin_private.talents SET uuid = gen_random_uuid() WHERE uuid IS NULL;

ALTER TABLE temenin_private.talents
  ALTER COLUMN uuid SET DEFAULT gen_random_uuid(),
  ALTER COLUMN uuid SET NOT NULL;

DO $$
DECLARE
  uuid_attnum smallint;
BEGIN
  SELECT attnum INTO uuid_attnum
  FROM pg_attribute
  WHERE attrelid = 'temenin_private.talents'::regclass
    AND attname = 'uuid'
    AND NOT attisdropped;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'temenin_private.talents'::regclass
      AND contype = 'u'
      AND conkey = ARRAY[uuid_attnum]
  ) THEN
    ALTER TABLE temenin_private.talents
      ADD CONSTRAINT talents_uuid_unique UNIQUE (uuid);
  END IF;
END;
$$;

CREATE OR REPLACE VIEW temenin_api.public_partners WITH (security_barrier = true) AS
SELECT p.id, p.name, p.image_url, p.rating, p.review_count, p.hourly_price, p.city,
  coalesce(
    array_agg(pc.category_id ORDER BY pc.category_id)
      FILTER (WHERE pc.category_id IS NOT NULL),
    '{}'::text[]
  ) AS category_ids,
  p.review_count_label,
  p.uuid
FROM temenin_private.talents p
LEFT JOIN temenin_private.partner_categories pc ON pc.partner_id = p.id
WHERE p.active AND p.verified
GROUP BY p.id, p.name, p.image_url, p.rating, p.review_count, p.hourly_price,
  p.city, p.review_count_label, p.uuid;

CREATE OR REPLACE VIEW temenin_api.public_talents WITH (security_barrier = true) AS
SELECT p.id, p.name, p.image_url, p.height_cm, p.weight_kg, p.hobbies,
       p.gallery_urls, p.rating, p.review_count, p.review_count_label,
       p.hourly_price, p.city,
       coalesce(
         array_agg(pc.category_id ORDER BY pc.category_id)
           FILTER (WHERE pc.category_id IS NOT NULL),
         '{}'::text[]
       ) AS category_ids,
       p.uuid
FROM temenin_private.talents p
LEFT JOIN temenin_private.partner_categories pc ON pc.partner_id = p.id
WHERE p.active AND p.verified
GROUP BY p.id, p.name, p.image_url, p.height_cm, p.weight_kg, p.hobbies,
         p.gallery_urls, p.rating, p.review_count, p.review_count_label,
         p.hourly_price, p.city, p.uuid;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
