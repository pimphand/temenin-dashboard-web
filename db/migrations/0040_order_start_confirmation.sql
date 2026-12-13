SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_api.orders
  ADD COLUMN start_requested_at timestamptz,
  ADD COLUMN started_at timestamptz;

-- Existing running orders were marked through the status update, which refreshed updated_at.
UPDATE temenin_api.orders
SET started_at = updated_at
WHERE status = 'berjalan';

CREATE OR REPLACE FUNCTION temenin_api.guard_production_order_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IN ('selesai', 'ditolak_admin', 'dibatalkan_customer')
      AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_status_locked';
    END IF;

    IF NEW.status = 'berjalan' AND OLD.status IS DISTINCT FROM NEW.status
      AND (OLD.status <> 'dikonfirmasi_admin' OR OLD.start_requested_at IS NULL OR NEW.started_at IS NULL) THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'start_requires_customer_confirmation';
    END IF;

    IF OLD.started_at IS NOT NULL AND NEW.started_at IS DISTINCT FROM OLD.started_at THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_start_time_locked';
    END IF;

    IF OLD.started_at IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status
      AND NEW.status NOT IN ('selesai', 'ditolak_admin') THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_status_locked';
    END IF;

    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION temenin_api.request_order_start(p_order_id uuid)
RETURNS TABLE(id uuid, status text, start_requested_at timestamptz, customer_id uuid, partner_id integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  v_customer_id uuid := temenin_private.request_subject();
  v_partner_id integer;
  v_status text;
  v_start_requested_at timestamptz;
  v_started_at timestamptz;
  v_order_customer_id uuid;
BEGIN
  SELECT pa.partner_id INTO v_partner_id
  FROM temenin_private.partner_accounts pa
  WHERE pa.customer_id = v_customer_id;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'talent_required';
  END IF;

  SELECT o.status, o.start_requested_at, o.started_at, o.customer_id
  INTO v_status, v_start_requested_at, v_started_at, v_order_customer_id
  FROM temenin_api.orders o
  WHERE o.id = p_order_id AND o.partner_id = v_partner_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'order_not_found';
  END IF;
  IF v_status <> 'dikonfirmasi_admin' OR v_started_at IS NOT NULL THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_not_startable';
  END IF;

  IF v_start_requested_at IS NULL THEN
    UPDATE temenin_api.orders o
    SET start_requested_at = now()
    WHERE o.id = p_order_id
    RETURNING o.start_requested_at INTO v_start_requested_at;
  END IF;

  RETURN QUERY SELECT p_order_id, v_status, v_start_requested_at, v_order_customer_id, v_partner_id;
END;
$$;

CREATE FUNCTION temenin_api.respond_order_start(p_order_id uuid, p_confirmed boolean)
RETURNS TABLE(id uuid, status text, start_requested_at timestamptz, started_at timestamptz, customer_id uuid, partner_id integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  v_customer_id uuid := temenin_private.request_subject();
  v_status text;
  v_start_requested_at timestamptz;
  v_started_at timestamptz;
  v_partner_id integer;
BEGIN
  IF p_confirmed IS NULL THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'invalid_confirmation';
  END IF;
  IF EXISTS (
    SELECT 1 FROM temenin_private.partner_accounts pa
    WHERE pa.customer_id = v_customer_id
  ) THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'customer_required';
  END IF;

  SELECT o.status, o.start_requested_at, o.started_at, o.partner_id
  INTO v_status, v_start_requested_at, v_started_at, v_partner_id
  FROM temenin_api.orders o
  WHERE o.id = p_order_id AND o.customer_id = v_customer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'order_not_found';
  END IF;
  IF p_confirmed AND v_status = 'berjalan' AND v_started_at IS NOT NULL THEN
    RETURN QUERY SELECT p_order_id, v_status, v_start_requested_at, v_started_at, v_customer_id, v_partner_id;
    RETURN;
  END IF;
  IF NOT p_confirmed AND v_status = 'dikonfirmasi_admin'
    AND v_start_requested_at IS NULL AND v_started_at IS NULL THEN
    RETURN QUERY SELECT p_order_id, v_status, v_start_requested_at, v_started_at, v_customer_id, v_partner_id;
    RETURN;
  END IF;
  IF v_status <> 'dikonfirmasi_admin' OR v_start_requested_at IS NULL OR v_started_at IS NOT NULL THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_start_not_requested';
  END IF;

  IF p_confirmed THEN
    UPDATE temenin_api.orders o
    SET status = 'berjalan', started_at = now()
    WHERE o.id = p_order_id
    RETURNING o.status, o.start_requested_at, o.started_at
    INTO v_status, v_start_requested_at, v_started_at;
  ELSE
    UPDATE temenin_api.orders o
    SET start_requested_at = NULL
    WHERE o.id = p_order_id
    RETURNING o.status, o.start_requested_at, o.started_at
    INTO v_status, v_start_requested_at, v_started_at;
  END IF;

  RETURN QUERY SELECT p_order_id, v_status, v_start_requested_at, v_started_at, v_customer_id, v_partner_id;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.request_order_start(uuid),
  temenin_api.respond_order_start(uuid, boolean)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.request_order_start(uuid),
  temenin_api.respond_order_start(uuid, boolean) TO temenin_customer;

CREATE OR REPLACE VIEW temenin_api.customer_orders WITH (security_barrier = true) AS
SELECT o.id, o.service_request, o.service_date, o.start_time, o.duration_hours,
       o.meeting_place, o.note, o.status, o.created_at, p.name AS partner_name,
       o.start_requested_at, o.started_at
FROM temenin_api.orders o
JOIN temenin_private.talents p ON p.id = o.partner_id
WHERE o.customer_id = temenin_private.request_subject();

CREATE OR REPLACE VIEW temenin_api.talent_orders WITH (security_barrier = true) AS
SELECT o.id, o.service_request, o.service_date, o.start_time, o.duration_hours,
       o.meeting_place, o.note, o.status, o.created_at,
       c.name AS customer_name, o.start_requested_at, o.started_at
FROM temenin_api.orders o
JOIN temenin_private.partner_accounts pa ON pa.partner_id = o.partner_id
JOIN temenin_api.customers c ON c.id = o.customer_id
WHERE pa.customer_id = temenin_private.request_subject();

CREATE OR REPLACE VIEW temenin_api.admin_production_order_details
  WITH (security_barrier = true) AS
SELECT o.id, o.service_request, o.service_date, o.start_time, o.duration_hours,
       o.meeting_place, o.note, o.status, o.created_at,
       c.name AS customer_name, p.name AS partner_name,
       o.start_requested_at, o.started_at
FROM temenin_api.orders o
JOIN temenin_api.customers c ON c.id = o.customer_id
JOIN temenin_private.talents p ON p.id = o.partner_id;

NOTIFY pgrst, 'reload schema';
RESET ROLE;
