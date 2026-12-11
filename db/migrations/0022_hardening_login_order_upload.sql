SET LOCAL ROLE temenin_owner;

-- 1. The database now enforces "one non-final order per customer" itself, so a
-- concurrent submission cannot create a second active order even if the check
-- in create_customer_order races.
CREATE UNIQUE INDEX production_orders_one_active_per_customer_idx
  ON temenin_api.orders (customer_id)
  WHERE status NOT IN ('selesai', 'ditolak_admin', 'dibatalkan_customer');

-- 2. Serialize order creation per customer before the active-order check so the
-- second submission waits and then sees the first order as pending.
CREATE OR REPLACE FUNCTION temenin_api.create_customer_order(
  p_partner_id integer,
  p_service_request text,
  p_service_date date,
  p_start_time time,
  p_duration_hours smallint,
  p_meeting_place text,
  p_note text
) RETURNS TABLE(id uuid, status text, created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, temenin_demo, pg_temp
AS $$
DECLARE
  v_customer_id uuid := temenin_private.request_subject();
BEGIN
  IF v_customer_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM temenin_api.customers c WHERE c.id = v_customer_id AND c.active
  ) THEN
    RAISE SQLSTATE '42501' USING MESSAGE = 'customer_unavailable';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('customer-order:' || v_customer_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM temenin_api.orders o
    WHERE o.customer_id = v_customer_id
      AND o.status NOT IN ('selesai', 'ditolak_admin', 'dibatalkan_customer')
  ) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_pending';
  END IF;

  IF p_partner_id IS NULL OR p_partner_id < 1
    OR p_service_request IS NULL OR length(trim(p_service_request)) NOT BETWEEN 1 AND 500
    OR p_service_date IS NULL OR p_service_date < current_date
    OR p_start_time IS NULL
    OR p_duration_hours IS NULL OR p_duration_hours NOT BETWEEN 1 AND 24
    OR p_meeting_place IS NULL OR length(trim(p_meeting_place)) NOT BETWEEN 1 AND 500
    OR length(coalesce(p_note, '')) > 2000 THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'invalid_input';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM temenin_demo.partners p
    WHERE p.id = p_partner_id AND p.active AND p.verified
  ) THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'partner_unavailable';
  END IF;

  RETURN QUERY
  INSERT INTO temenin_api.orders AS new_order (
    customer_id, partner_id, service_request, service_date, start_time,
    duration_hours, meeting_place, note
  ) VALUES (
    v_customer_id, p_partner_id, trim(p_service_request), p_service_date, p_start_time,
    p_duration_hours, trim(p_meeting_place), coalesce(p_note, '')
  )
  RETURNING new_order.id, new_order.status, new_order.created_at;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.create_customer_order(integer, text, date, time, smallint, text, text)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.create_customer_order(integer, text, date, time, smallint, text, text)
  TO temenin_customer;

-- 3. Lock admin login attempts per (email, source) instead of per email, so one
-- caller cannot lock the admin account out by spending five wrong guesses.
ALTER TABLE temenin_private.admin_login_attempts
  ADD COLUMN source text NOT NULL DEFAULT 'unknown' CHECK (length(source) BETWEEN 1 AND 100);
ALTER TABLE temenin_private.admin_login_attempts DROP CONSTRAINT admin_login_attempts_pkey;
ALTER TABLE temenin_private.admin_login_attempts ADD PRIMARY KEY (email, source);

REVOKE ALL ON FUNCTION temenin_api.lookup_admin_password(text) FROM temenin_auth;
DROP FUNCTION temenin_api.lookup_admin_password(text);

CREATE FUNCTION temenin_api.lookup_admin_password(p_email text, p_source text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  normalized_email text := lower(trim(p_email));
  normalized_source text := left(lower(coalesce(nullif(trim(p_source), ''), 'unknown')), 100);
  window_started timestamptz;
  attempt_count smallint;
  locked_until timestamptz;
  admin_account jsonb;
BEGIN
  IF normalized_email IS NULL OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' OR length(normalized_email) > 254 THEN
    RAISE EXCEPTION 'invalid admin login' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('admin-password:' || normalized_email || ':' || normalized_source, 0));
  INSERT INTO temenin_private.admin_login_attempts (email, source)
    VALUES (normalized_email, normalized_source) ON CONFLICT DO NOTHING;
  SELECT window_started_at, attempts, admin_login_attempts.locked_until
    INTO window_started, attempt_count, locked_until
    FROM temenin_private.admin_login_attempts
    WHERE email = normalized_email AND source = normalized_source FOR UPDATE;
  IF window_started < now() - interval '15 minutes' THEN
    UPDATE temenin_private.admin_login_attempts
      SET window_started_at = now(), attempts = 0, locked_until = NULL
      WHERE email = normalized_email AND source = normalized_source;
    attempt_count := 0;
    locked_until := NULL;
  END IF;
  IF locked_until > now() THEN RETURN jsonb_build_object('allowed', false); END IF;
  IF attempt_count >= 5 THEN
    UPDATE temenin_private.admin_login_attempts
      SET locked_until = now() + interval '15 minutes'
      WHERE email = normalized_email AND source = normalized_source;
    RETURN jsonb_build_object('allowed', false);
  END IF;
  UPDATE temenin_private.admin_login_attempts
    SET attempts = attempts + 1
    WHERE email = normalized_email AND source = normalized_source;
  SELECT jsonb_build_object('id', id, 'email', email, 'name', name, 'password_hash', password_hash)
    INTO admin_account FROM temenin_api.admins WHERE email = normalized_email AND active;
  RETURN jsonb_build_object('allowed', true, 'admin', admin_account);
END
$$;

REVOKE ALL ON FUNCTION temenin_api.lookup_admin_password(text, text)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.lookup_admin_password(text, text) TO temenin_auth;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
