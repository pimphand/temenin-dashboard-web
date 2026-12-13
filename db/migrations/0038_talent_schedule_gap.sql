SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_private.talents
  ADD COLUMN schedule_gap_hours smallint NOT NULL DEFAULT 2
    CHECK (schedule_gap_hours BETWEEN 2 AND 24);

CREATE OR REPLACE VIEW temenin_api.own_talent_profile WITH (security_barrier = true) AS
SELECT pa.partner_id, t.schedule_gap_hours
FROM temenin_private.partner_accounts pa
JOIN temenin_private.talents t ON t.id = pa.partner_id
WHERE pa.customer_id = temenin_private.request_subject();

CREATE FUNCTION temenin_api.update_own_talent_schedule_gap(p_schedule_gap_hours smallint)
RETURNS TABLE(schedule_gap_hours smallint)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
DECLARE
  v_partner_id integer;
BEGIN
  IF p_schedule_gap_hours IS NULL OR p_schedule_gap_hours NOT BETWEEN 2 AND 24 THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'invalid_schedule_gap';
  END IF;

  SELECT pa.partner_id INTO v_partner_id
  FROM temenin_private.partner_accounts pa
  WHERE pa.customer_id = temenin_private.request_subject();
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'talent_profile_not_found';
  END IF;

  RETURN QUERY
  UPDATE temenin_private.talents t
  SET schedule_gap_hours = p_schedule_gap_hours
  WHERE t.id = v_partner_id
  RETURNING t.schedule_gap_hours;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.update_own_talent_schedule_gap(smallint)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.update_own_talent_schedule_gap(smallint)
  TO temenin_customer;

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
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  v_customer_id uuid := temenin_private.request_subject();
  v_schedule_gap_hours smallint;
  v_start_at timestamp;
BEGIN
  IF v_customer_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM temenin_api.customers c WHERE c.id = v_customer_id AND c.active
  ) THEN
    RAISE SQLSTATE '42501' USING MESSAGE = 'customer_unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM temenin_private.partner_accounts pa
    WHERE pa.customer_id = v_customer_id
  ) THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'talent_cannot_order';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM temenin_private.customer_profiles p
    WHERE p.customer_id = v_customer_id AND p.verified_at IS NOT NULL
      AND length(trim(p.full_address)) BETWEEN 1 AND 500
      AND p.postal_code ~ '^[0-9]{5}$'
      AND length(trim(p.province)) BETWEEN 1 AND 100
      AND length(trim(p.city)) BETWEEN 1 AND 100
      AND length(trim(p.district)) BETWEEN 1 AND 100
      AND length(trim(p.village)) BETWEEN 1 AND 100
      AND p.ktp_storage_key IS NOT NULL AND p.ktp_mime IS NOT NULL
      AND cardinality(p.photo_storage_keys) = 3
    FOR SHARE
  ) THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'customer_profile_unverified';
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

  SELECT t.schedule_gap_hours INTO v_schedule_gap_hours
  FROM temenin_private.talents t
  WHERE t.id = p_partner_id AND t.active AND t.verified
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'partner_unavailable';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('talent-schedule:' || p_partner_id::text, 0));
  v_start_at := p_service_date + p_start_time;

  -- A 24-hour duration plus a 24-hour gap can reach two calendar days away.
  IF EXISTS (
    SELECT 1 FROM temenin_api.orders o
    WHERE o.partner_id = p_partner_id
      AND o.service_date BETWEEN p_service_date - 2 AND p_service_date + 2
      AND o.status NOT IN ('selesai', 'ditolak_admin', 'dibatalkan_customer')
      AND (o.service_date + o.start_time)
        < v_start_at + (p_duration_hours + v_schedule_gap_hours) * interval '1 hour'
      AND (o.service_date + o.start_time)
        + (o.duration_hours + v_schedule_gap_hours) * interval '1 hour' > v_start_at
  ) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'schedule_conflict';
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

RESET ROLE;
NOTIFY pgrst, 'reload schema';
