SET LOCAL ROLE temenin_owner;

-- Customers may only hold one active order at a time. A new order is allowed
-- once every earlier order reached a final status, matching the final statuses
-- the customer cancel endpoint and admin workflow already lock.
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

RESET ROLE;
NOTIFY pgrst, 'reload schema';
