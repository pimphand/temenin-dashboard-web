SET LOCAL ROLE temenin_owner;

CREATE OR REPLACE VIEW temenin_api.own_talent_profile WITH (security_barrier = true) AS
SELECT pa.partner_id, t.schedule_gap_hours, t.name, t.city, t.hourly_price,
       t.height_cm, t.weight_kg, t.hobbies
FROM temenin_private.partner_accounts pa
JOIN temenin_private.talents t ON t.id = pa.partner_id
WHERE pa.customer_id = temenin_private.request_subject();

CREATE FUNCTION temenin_api.update_own_talent_profile(
  p_name text,
  p_city text,
  p_hourly_price integer,
  p_height_cm smallint,
  p_weight_kg smallint,
  p_hobbies text[]
) RETURNS TABLE(name text, city text, hourly_price integer, height_cm smallint, weight_kg smallint, hobbies text[])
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
      hobbies = p_hobbies
  WHERE t.id = v_partner_id
  RETURNING t.name, t.city, t.hourly_price, t.height_cm, t.weight_kg, t.hobbies;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.update_own_talent_profile(text, text, integer, smallint, smallint, text[])
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.update_own_talent_profile(text, text, integer, smallint, smallint, text[])
  TO temenin_customer;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
