SET LOCAL ROLE temenin_owner;

ALTER TABLE temenin_api.orders
  ADD COLUMN hourly_rate_snapshot integer,
  ADD COLUMN earning_amount_snapshot integer,
  ADD CONSTRAINT production_orders_earning_snapshot_check CHECK (
    (hourly_rate_snapshot IS NULL AND earning_amount_snapshot IS NULL)
    OR (hourly_rate_snapshot IS NOT NULL AND earning_amount_snapshot IS NOT NULL
      AND hourly_rate_snapshot > 0 AND earning_amount_snapshot > 0
      AND earning_amount_snapshot::bigint = hourly_rate_snapshot::bigint * duration_hours)
  );

ALTER TABLE temenin_private.order_transactions
  DROP CONSTRAINT order_transactions_kind_check,
  ADD CONSTRAINT order_transactions_kind_check
    CHECK (kind IN ('payment', 'earning', 'collection', 'refund', 'payout')),
  ADD COLUMN cash_received boolean NOT NULL DEFAULT true,
  ALTER COLUMN admin_id DROP NOT NULL;
CREATE UNIQUE INDEX order_transactions_one_earning_per_order
  ON temenin_private.order_transactions (order_ref) WHERE kind = 'earning';

CREATE OR REPLACE VIEW temenin_private.order_journal AS
SELECT t.id, line.account,
  CASE WHEN t.reverses IS NULL THEN line.debit ELSE line.credit END AS debit,
  CASE WHEN t.reverses IS NULL THEN line.credit ELSE line.debit END AS credit
FROM temenin_private.order_transactions t
CROSS JOIN LATERAL (VALUES
  ('Kas/Bank', CASE WHEN (t.kind = 'payment' AND t.cash_received) OR t.kind = 'collection' THEN t.amount ELSE 0 END,
               CASE WHEN t.kind IN ('refund', 'payout') AND t.cash_received THEN t.amount ELSE 0 END),
  ('Piutang pesanan', CASE WHEN t.kind = 'earning' OR (t.kind = 'payment' AND NOT t.cash_received) THEN t.amount ELSE 0 END,
                       CASE WHEN t.kind = 'collection' OR (t.kind = 'refund' AND NOT t.cash_received) THEN t.amount ELSE 0 END),
  ('Pendapatan fee', CASE WHEN t.kind = 'refund' THEN t.app_fee ELSE 0 END,
                     CASE WHEN t.kind IN ('payment', 'earning') THEN t.app_fee ELSE 0 END),
  ('Saldo mitra', CASE WHEN t.kind IN ('refund', 'payout') THEN t.amount - t.app_fee ELSE 0 END,
                  CASE WHEN t.kind IN ('payment', 'earning') THEN t.amount - t.app_fee ELSE 0 END)
) line(account, debit, credit)
WHERE line.debit <> 0 OR line.credit <> 0;

CREATE OR REPLACE FUNCTION temenin_private.snapshot_order_earning() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
DECLARE
  v_hourly_rate integer;
  v_amount bigint;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.hourly_rate_snapshot IS DISTINCT FROM OLD.hourly_rate_snapshot
      OR NEW.earning_amount_snapshot IS DISTINCT FROM OLD.earning_amount_snapshot THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'order_price_locked';
    END IF;
    RETURN NEW;
  END IF;

  SELECT t.hourly_price INTO v_hourly_rate
  FROM temenin_private.talents t
  WHERE t.id = NEW.partner_id AND t.active AND t.verified
  FOR SHARE;
  IF NOT FOUND OR v_hourly_rate IS NULL OR v_hourly_rate <= 0 THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'partner_unavailable';
  END IF;

  v_amount := v_hourly_rate::bigint * NEW.duration_hours;
  IF v_amount > 2147483647 THEN
    RAISE SQLSTATE '22023' USING MESSAGE = 'order_amount_out_of_range';
  END IF;
  NEW.hourly_rate_snapshot := v_hourly_rate;
  NEW.earning_amount_snapshot := v_amount::integer;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION temenin_private.snapshot_order_earning()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
CREATE TRIGGER production_order_earning_snapshot
  BEFORE INSERT OR UPDATE ON temenin_api.orders
  FOR EACH ROW EXECUTE FUNCTION temenin_private.snapshot_order_earning();

CREATE FUNCTION temenin_private.record_completed_order_earning() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
DECLARE
  v_settings temenin_private.fee_settings;
  v_existing temenin_private.order_transactions;
  v_fee integer;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status <> 'selesai'
    OR NEW.earning_amount_snapshot IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('temenin:order:' || NEW.id::text, 0));

  IF EXISTS (
    SELECT FROM temenin_private.order_transactions t
    WHERE t.order_ref = NEW.id::text AND t.kind IN ('payment', 'earning')
      AND t.reverses IS NULL
      AND NOT EXISTS (SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id)
  ) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_existing FROM temenin_private.order_transactions t
  WHERE t.evidence = 'order-completed:' || NEW.id::text;
  IF FOUND THEN
    IF v_existing.order_ref <> NEW.id::text OR v_existing.partner_id <> NEW.partner_id
      OR v_existing.kind <> 'earning' OR v_existing.amount <> NEW.earning_amount_snapshot THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'duplicate_evidence';
    END IF;
    RETURN NEW;
  END IF;

  SELECT * INTO STRICT v_settings FROM temenin_private.fee_settings WHERE id = 1;
  v_fee := CASE WHEN v_settings.app_fee_type = 'percent'
    THEN round(NEW.earning_amount_snapshot * v_settings.app_fee_value / 100)
    ELSE least(v_settings.app_fee_value, NEW.earning_amount_snapshot) END;

  INSERT INTO temenin_private.order_transactions
    (order_ref, partner_id, kind, amount, app_fee, fee_type, fee_value,
     evidence, effective_date, admin_id, reverses, cash_received)
  VALUES
    (NEW.id::text, NEW.partner_id, 'earning', NEW.earning_amount_snapshot, v_fee,
     v_settings.app_fee_type, v_settings.app_fee_value,
     'order-completed:' || NEW.id::text,
     (NEW.updated_at AT TIME ZONE 'Asia/Jakarta')::date, NULL, NULL, false);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION temenin_private.record_completed_order_earning()
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
CREATE TRIGGER production_order_completed_earning
  AFTER UPDATE OF status ON temenin_api.orders
  FOR EACH ROW EXECUTE FUNCTION temenin_private.record_completed_order_earning();

CREATE OR REPLACE FUNCTION temenin_api.record_order_transaction(
  p_kind text, p_order_ref text, p_partner_id integer, p_amount integer,
  p_evidence text, p_date date, p_reverses bigint
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_payment temenin_private.order_transactions;
  v_target temenin_private.order_transactions;
  v_existing temenin_private.order_transactions;
  v_collection temenin_private.order_transactions;
  v_settings temenin_private.fee_settings;
  v_refunded bigint;
  v_reversed_fee bigint;
  v_paid bigint;
  v_fee integer := 0;
  v_fee_type text;
  v_fee_value numeric;
  v_cash_received boolean := true;
  v_admin uuid := temenin_private.request_subject();
  v_id bigint;
BEGIN
  p_order_ref := trim(p_order_ref);
  p_evidence := trim(p_evidence);
  IF p_kind IS NULL OR p_kind NOT IN ('payment', 'refund', 'payout', 'reversal')
    OR p_evidence IS NULL OR length(p_evidence) NOT BETWEEN 1 AND 200
    OR p_date IS NULL OR p_date > (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'invalid_transaction';
  END IF;
  IF p_kind = 'reversal' THEN
    SELECT * INTO v_target FROM temenin_private.order_transactions WHERE id = p_reverses AND reverses IS NULL;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'transaction_not_found'; END IF;
    p_order_ref := v_target.order_ref;
    p_partner_id := v_target.partner_id;
    p_amount := v_target.amount;
    v_cash_received := v_target.cash_received;
  ELSE
    IF p_order_ref IS NULL OR length(p_order_ref) NOT BETWEEN 1 AND 120 OR p_amount IS NULL OR p_amount <= 0
      OR p_reverses IS NOT NULL THEN
      RAISE SQLSTATE 'PT400' USING MESSAGE = 'invalid_transaction';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('temenin:order:' || p_order_ref, 0));

  IF p_kind = 'payment' THEN
    SELECT * INTO v_payment FROM temenin_private.order_transactions t
    WHERE t.order_ref = p_order_ref AND t.kind = 'earning' AND t.reverses IS NULL
      AND NOT EXISTS (SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id);
    IF FOUND THEN
      p_kind := 'collection';
    END IF;
  END IF;

  SELECT * INTO v_existing FROM temenin_private.order_transactions WHERE evidence = p_evidence;
  IF FOUND THEN
    IF v_existing.order_ref = p_order_ref AND v_existing.effective_date = p_date
      AND v_existing.amount = p_amount AND v_existing.reverses IS NOT DISTINCT FROM p_reverses
      AND (p_kind = 'reversal' OR v_existing.kind = p_kind)
      AND v_existing.cash_received IS NOT DISTINCT FROM v_cash_received
      AND (p_kind IN ('refund', 'payout') OR v_existing.partner_id = p_partner_id) THEN
      RETURN v_existing.id::text;
    END IF;
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'duplicate_evidence';
  END IF;

  IF p_kind = 'reversal' THEN
    IF p_date < v_target.effective_date OR EXISTS (
      SELECT FROM temenin_private.order_transactions t
      WHERE t.order_ref = p_order_ref
        AND (t.reverses = v_target.id OR (t.id > v_target.id AND t.reverses IS NULL AND NOT EXISTS (
          SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id
        )))
    ) THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'reverse_latest_first';
    END IF;
    p_kind := v_target.kind;
    v_fee := v_target.app_fee;
    v_fee_type := v_target.fee_type;
    v_fee_value := v_target.fee_value;
  ELSE
    SELECT * INTO v_payment FROM temenin_private.order_transactions t
    WHERE t.order_ref = p_order_ref AND t.kind IN ('payment', 'earning') AND t.reverses IS NULL
      AND NOT EXISTS (SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id);
    IF p_kind = 'payment' THEN
      IF v_payment.id IS NOT NULL THEN RAISE SQLSTATE 'PT409' USING MESSAGE = 'payment_exists'; END IF;
      IF NOT EXISTS (SELECT FROM temenin_private.talents WHERE id = p_partner_id) THEN
        RAISE SQLSTATE 'PT404' USING MESSAGE = 'partner_not_found';
      END IF;
      SELECT * INTO STRICT v_settings FROM temenin_private.fee_settings WHERE id = 1;
      v_fee_type := v_settings.app_fee_type;
      v_fee_value := v_settings.app_fee_value;
      v_fee := CASE WHEN v_fee_type = 'percent' THEN round(p_amount * v_fee_value / 100) ELSE least(v_fee_value, p_amount) END;
    ELSIF p_kind = 'collection' THEN
      IF v_payment.id IS NULL OR v_payment.kind <> 'earning' THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'payment_exists';
      END IF;
      IF p_date < v_payment.effective_date THEN
        RAISE SQLSTATE 'PT400' USING MESSAGE = 'date_before_payment';
      END IF;
      SELECT coalesce(sum(t.amount), 0) INTO v_refunded
      FROM temenin_private.order_transactions t
      WHERE t.order_ref = p_order_ref AND t.kind = 'refund' AND t.reverses IS NULL
        AND NOT EXISTS (SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id);
      IF p_amount <> v_payment.amount - v_refunded OR EXISTS (
        SELECT FROM temenin_private.order_transactions t
        WHERE t.order_ref = p_order_ref AND t.kind = 'collection' AND t.reverses IS NULL
          AND NOT EXISTS (SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id)
      ) THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'payment_exists';
      END IF;
      IF p_partner_id IS DISTINCT FROM v_payment.partner_id THEN
        RAISE SQLSTATE 'PT404' USING MESSAGE = 'partner_not_found';
      END IF;
      v_cash_received := true;
    ELSE
      IF v_payment.id IS NULL THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'payment_not_found'; END IF;
      IF p_date < v_payment.effective_date THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'date_before_payment'; END IF;
      p_partner_id := v_payment.partner_id;
      v_cash_received := v_payment.cash_received;
      IF p_kind = 'refund' AND v_payment.kind = 'earning' THEN
        SELECT * INTO v_collection FROM temenin_private.order_transactions t
        WHERE t.order_ref = p_order_ref AND t.kind = 'collection' AND t.reverses IS NULL
          AND NOT EXISTS (SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id);
        IF FOUND THEN v_cash_received := true; END IF;
      END IF;
      SELECT coalesce(sum(amount) FILTER (WHERE kind = 'refund'), 0),
             coalesce(sum(app_fee) FILTER (WHERE kind = 'refund'), 0),
             coalesce(sum(amount) FILTER (WHERE kind = 'payout'), 0)
      INTO v_refunded, v_reversed_fee, v_paid
      FROM temenin_private.order_transactions t
      WHERE t.order_ref = p_order_ref AND t.reverses IS NULL
        AND NOT EXISTS (SELECT FROM temenin_private.order_transactions r WHERE r.reverses = t.id);
      IF p_kind = 'refund' THEN
        IF v_refunded + p_amount > v_payment.amount THEN
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'refund_exceeds_payment';
        END IF;
        v_fee := round((v_refunded + p_amount) * v_payment.app_fee::numeric / v_payment.amount) - v_reversed_fee;
      ELSIF p_amount > v_payment.amount - v_payment.app_fee - (v_refunded - v_reversed_fee) - v_paid THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'payout_exceeds_balance';
      END IF;
    END IF;
  END IF;

  INSERT INTO temenin_private.order_transactions
    (order_ref, partner_id, kind, amount, app_fee, fee_type, fee_value,
     evidence, effective_date, admin_id, reverses, cash_received)
  VALUES
    (p_order_ref, p_partner_id, p_kind, p_amount, v_fee, v_fee_type, v_fee_value,
     p_evidence, p_date, v_admin, p_reverses, v_cash_received)
  RETURNING id INTO v_id;
  RETURN v_id::text;
END;
$$;

CREATE OR REPLACE FUNCTION temenin_api.order_accounting_report(p_before bigint DEFAULT NULL, p_partner_id integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_admin boolean := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role' = 'temenin_admin', false);
  v_partner integer;
  v_report jsonb;
BEGIN
  IF NOT v_admin THEN
    SELECT partner_id INTO v_partner FROM temenin_private.partner_accounts
    WHERE customer_id = temenin_private.request_subject();
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;

  WITH scoped AS (
    SELECT * FROM temenin_private.order_transactions
    WHERE (v_admin AND (p_partner_id IS NULL OR partner_id = p_partner_id)) OR partner_id = v_partner
  ), page AS (
    SELECT * FROM scoped WHERE p_before IS NULL OR id < p_before ORDER BY id DESC LIMIT 51
  ), balances AS (
    SELECT coalesce(sum((CASE WHEN reverses IS NULL THEN 1 ELSE -1 END)::bigint
      * (amount - app_fee) * CASE WHEN kind IN ('payment', 'earning') THEN 1 WHEN kind = 'collection' THEN 0 ELSE -1 END), 0) AS partner_balance,
      coalesce(sum((CASE WHEN reverses IS NULL THEN 1 ELSE -1 END)::bigint * amount
        * CASE WHEN kind IN ('payment', 'collection') THEN 1 WHEN kind IN ('refund', 'payout') THEN -1 ELSE 0 END
        * CASE WHEN cash_received OR kind = 'collection' THEN 1 ELSE 0 END), 0) AS cash_balance,
      coalesce(sum((CASE WHEN reverses IS NULL THEN 1 ELSE -1 END)::bigint * app_fee
        * CASE WHEN kind IN ('payment', 'earning') THEN 1 WHEN kind = 'refund' THEN -1 ELSE 0 END), 0) AS fee_income
    FROM scoped
  )
  SELECT jsonb_build_object(
    'partner_balance', balances.partner_balance::text,
    'cash_balance', CASE WHEN v_admin THEN balances.cash_balance::text END,
    'fee_income', CASE WHEN v_admin THEN balances.fee_income::text END,
    'has_more', (SELECT count(*) > 50 FROM page),
    'transactions', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object('id', t.id::text, 'order_ref', t.order_ref, 'kind', t.kind,
          'amount', t.amount, 'app_fee', t.app_fee, 'partner_amount', t.amount - t.app_fee,
          'date', t.effective_date, 'reverses', t.reverses::text, 'partner_name', p.name)
        || CASE WHEN v_admin THEN jsonb_build_object(
          'evidence', t.evidence, 'recorded_at', t.recorded_at, 'recorded_by', coalesce(a.name, 'Otomatis'),
          'journal', (SELECT jsonb_agg(jsonb_build_object('account', j.account, 'debit', j.debit, 'credit', j.credit)
            ORDER BY j.account) FROM temenin_private.order_journal j WHERE j.id = t.id)
        ) ELSE '{}'::jsonb END
        ORDER BY t.id DESC)
      FROM (SELECT * FROM page ORDER BY id DESC LIMIT 50) t
      JOIN temenin_private.talents p ON p.id = t.partner_id
      LEFT JOIN temenin_api.admins a ON a.id = t.admin_id
    ), '[]'::jsonb)
  ) INTO v_report FROM balances;
  RETURN v_report;
END;
$$;

REVOKE ALL ON FUNCTION temenin_api.record_order_transaction(text, text, integer, integer, text, date, bigint)
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer;
GRANT EXECUTE ON FUNCTION temenin_api.record_order_transaction(text, text, integer, integer, text, date, bigint)
  TO temenin_admin;
REVOKE ALL ON FUNCTION temenin_api.order_accounting_report(bigint, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION temenin_api.order_accounting_report(bigint, integer) TO temenin_admin, temenin_customer;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
