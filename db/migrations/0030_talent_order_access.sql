SET LOCAL ROLE temenin_owner;

CREATE FUNCTION temenin_private.is_talent_customer() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, temenin_private
AS $$
  SELECT EXISTS (
    SELECT 1 FROM temenin_private.partner_accounts pa
    WHERE pa.customer_id = temenin_private.request_subject()
  )
$$;

REVOKE ALL ON FUNCTION temenin_private.is_talent_customer()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_private.is_talent_customer() TO temenin_customer;

CREATE VIEW temenin_api.own_talent_profile WITH (security_barrier = true) AS
SELECT pa.partner_id
FROM temenin_private.partner_accounts pa
WHERE pa.customer_id = temenin_private.request_subject();

REVOKE ALL ON temenin_api.own_talent_profile
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.own_talent_profile TO temenin_customer;

DROP POLICY production_order_customer_cancel ON temenin_api.orders;
CREATE POLICY production_order_customer_cancel ON temenin_api.orders
  FOR UPDATE TO temenin_customer
  USING (customer_id = temenin_private.request_subject()
    AND status = 'menunggu_admin'
    AND NOT temenin_private.is_talent_customer())
  WITH CHECK (customer_id = temenin_private.request_subject()
    AND status = 'dibatalkan_customer'
    AND NOT temenin_private.is_talent_customer());

CREATE VIEW temenin_api.talent_orders WITH (security_barrier = true) AS
SELECT o.id, o.service_request, o.service_date, o.start_time, o.duration_hours,
       o.meeting_place, o.note, o.status, o.created_at,
       c.name AS customer_name
FROM temenin_api.orders o
JOIN temenin_private.partner_accounts pa ON pa.partner_id = o.partner_id
JOIN temenin_api.customers c ON c.id = o.customer_id
WHERE pa.customer_id = temenin_private.request_subject();

REVOKE ALL ON temenin_api.talent_orders
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.talent_orders TO temenin_customer;

CREATE OR REPLACE VIEW temenin_api.admin_production_orders
  WITH (security_barrier = true, security_invoker = true) AS
SELECT id, status, customer_id, partner_id FROM temenin_api.orders;
GRANT SELECT ON temenin_api.admin_production_orders TO temenin_admin;
GRANT UPDATE (status) ON temenin_api.admin_production_orders TO temenin_admin;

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
    SELECT 1 FROM temenin_api.public_talents t
    WHERE t.id = p_partner_id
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

RESET ROLE;
NOTIFY pgrst, 'reload schema';
