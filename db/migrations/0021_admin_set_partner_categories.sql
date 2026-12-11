SET LOCAL ROLE temenin_owner;

-- Replace a partner's service category links in one call. Category ids are
-- validated before the old links are removed, and the delete/insert pair runs
-- in the caller's transaction so a partner never keeps a partial selection.
CREATE OR REPLACE FUNCTION temenin_api.set_partner_categories(
  p_partner_id integer,
  p_category_ids text[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = temenin_demo, temenin_api, pg_temp
AS $$
DECLARE
  v_category_ids text[] := coalesce(p_category_ids, '{}'::text[]);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM temenin_demo.partners WHERE id = p_partner_id) THEN
    RAISE EXCEPTION 'partner_not_found' USING ERRCODE = 'PT404';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_category_ids) AS requested(category_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM temenin_demo.categories c WHERE c.id = requested.category_id
    )
  ) THEN
    RAISE EXCEPTION 'unknown_category' USING ERRCODE = 'PT422';
  END IF;
  DELETE FROM temenin_demo.partner_categories WHERE partner_id = p_partner_id;
  INSERT INTO temenin_demo.partner_categories (partner_id, category_id)
  SELECT p_partner_id, requested.category_id FROM unnest(v_category_ids) AS requested(category_id);
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.set_partner_categories(integer, text[])
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer;
GRANT EXECUTE ON FUNCTION temenin_api.set_partner_categories(integer, text[]) TO temenin_admin;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
