-- Run after migrations in an isolated test database.
BEGIN;
INSERT INTO temenin_api.admins (id, email, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'admin@accounting.test', 'Admin test');
INSERT INTO temenin_api.customers (id, email, name) VALUES
  ('00000000-0000-0000-0000-000000000002', 'first@accounting.test', 'First test'),
  ('00000000-0000-0000-0000-000000000003', 'other@accounting.test', 'Other test');
INSERT INTO temenin_private.talents
  (id, name, gender, rating, review_count, review_count_label, hourly_price, city, distance_km, online,
   age, languages, completed_activities, biography, active, verified)
VALUES
  (101, 'First test', 'Pria', 0, 0, '0', 100000, 'Jakarta', 0, true, 21, 'Indonesia', 0, 'Test', true, true),
  (102, 'Other test', 'Pria', 0, 0, '0', 100000, 'Jakarta', 0, true, 21, 'Indonesia', 0, 'Test', true, true);

SELECT set_config('request.jwt.claims', '{"role":"temenin_admin","sub":"00000000-0000-0000-0000-000000000001"}', true);
SET LOCAL ROLE temenin_admin;
UPDATE temenin_api.admin_fee_settings SET app_fee_type = 'percent', app_fee_value = 20;
SELECT temenin_api.link_partner_account(101, 'first@accounting.test');
SELECT temenin_api.link_partner_account(102, 'other@accounting.test');
RESET ROLE;
SET LOCAL ROLE temenin_owner;
INSERT INTO temenin_api.orders
  (id, customer_id, partner_id, service_request, service_date, start_time, duration_hours, meeting_place, status, started_at)
VALUES
  ('10000000-0000-0000-0000-000000000041', '00000000-0000-0000-0000-000000000003', 101,
   'Test order', current_date, TIME '12:00', 2, 'Test location', 'berjalan', now());
UPDATE temenin_private.talents SET hourly_price = 150000 WHERE id = 101;
SET LOCAL ROLE temenin_admin;
UPDATE temenin_api.admin_production_orders SET status = 'selesai'
WHERE id = '10000000-0000-0000-0000-000000000041';
RESET ROLE;
SET LOCAL ROLE temenin_owner;
UPDATE temenin_api.admin_production_orders SET status = 'selesai'
WHERE id = '10000000-0000-0000-0000-000000000041';
DO $$
BEGIN
  IF (SELECT count(*) FROM temenin_private.order_transactions
      WHERE order_ref = '10000000-0000-0000-0000-000000000041') <> 1
    OR (SELECT amount FROM temenin_private.order_transactions
        WHERE order_ref = '10000000-0000-0000-0000-000000000041') <> 200000
    OR (SELECT app_fee FROM temenin_private.order_transactions
        WHERE order_ref = '10000000-0000-0000-0000-000000000041') <> 40000 THEN
    RAISE EXCEPTION 'completion did not record exactly one earning from the order price snapshot';
  END IF;
END $$;
SET LOCAL ROLE temenin_admin;
DO $$
DECLARE
  payment_id text;
  collection_id text;
  payout_id text;
  report jsonb;
BEGIN
  IF (SELECT email FROM temenin_api.admin_partner_report_access WHERE partner_id = 101) IS DISTINCT FROM 'first@accounting.test' THEN
    RAISE EXCEPTION 'admin cannot see the linked account';
  END IF;
  payment_id := temenin_api.record_order_transaction('payment', 'order-1', 101, 100000, 'receipt-1', DATE '2025-01-01', NULL);
  IF payment_id <> temenin_api.record_order_transaction('payment', 'order-1', 101, 100000, 'receipt-1', DATE '2025-01-01', NULL) THEN
    RAISE EXCEPTION 'retry posted a second payment';
  END IF;
  BEGIN
    PERFORM temenin_api.record_order_transaction('payment', 'order-1', 101, 100000, 'receipt-duplicate', DATE '2025-01-01', NULL);
    RAISE EXCEPTION 'duplicate payment accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  report := temenin_api.order_accounting_report(NULL, 101);
  IF report ->> 'partner_balance' IS DISTINCT FROM '240000'
    OR report ->> 'fee_income' IS DISTINCT FROM '60000'
    OR report ->> 'cash_balance' IS DISTINCT FROM '100000' THEN
    RAISE EXCEPTION 'uncollected earning changed cash balance or was not credited: %', report;
  END IF;
  collection_id := temenin_api.record_order_transaction('payment', '10000000-0000-0000-0000-000000000041', 101, 200000,
    'receipt-completed-order', (now() AT TIME ZONE 'Asia/Jakarta')::date, NULL);
  IF collection_id <> temenin_api.record_order_transaction('payment', '10000000-0000-0000-0000-000000000041', 101, 200000,
    'receipt-completed-order', (now() AT TIME ZONE 'Asia/Jakarta')::date, NULL)
    THEN
    RAISE EXCEPTION 'verified payment after earning was not idempotently recorded as collection';
  END IF;
  report := temenin_api.order_accounting_report(NULL, 101);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(report -> 'transactions') AS item
    WHERE item ->> 'id' = collection_id AND item ->> 'kind' = 'collection'
  ) THEN
    RAISE EXCEPTION 'verified payment after earning was not recorded as a collection';
  END IF;

  UPDATE temenin_api.admin_fee_settings SET app_fee_type = 'fixed', app_fee_value = 50000;
  PERFORM temenin_api.record_order_transaction('payment', 'order-2', 102, 40000, 'receipt-2', DATE '2025-01-01', NULL);
  PERFORM temenin_api.record_order_transaction('refund', 'order-1', NULL, 25000, 'refund-1', DATE '2025-01-02', NULL);
  payout_id := temenin_api.record_order_transaction('payout', 'order-1', NULL, 20000, 'payout-1', DATE '2025-01-03', NULL);
  PERFORM temenin_api.record_order_transaction('reversal', NULL, NULL, NULL, 'correction-1', DATE '2025-01-04', payout_id::bigint);
  BEGIN
    PERFORM temenin_api.record_order_transaction('payout', 'order-1', NULL, 60001, 'payout-over', DATE '2025-01-05', NULL);
    RAISE EXCEPTION 'overpayment accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  BEGIN
    PERFORM temenin_api.record_order_transaction('refund', 'order-1', NULL, 75001, 'refund-over', DATE '2025-01-05', NULL);
    RAISE EXCEPTION 'excess refund accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  report := temenin_api.order_accounting_report(NULL, 101);
  IF report ->> 'partner_balance' IS DISTINCT FROM '220000'
    OR report ->> 'fee_income' IS DISTINCT FROM '55000'
    OR report ->> 'cash_balance' IS DISTINCT FROM '275000'
    OR jsonb_array_length(report -> 'transactions') <> 6 THEN
    RAISE EXCEPTION 'unexpected balances: %', report;
  END IF;
END $$;
RESET ROLE;

DO $$
BEGIN
  IF EXISTS (SELECT id FROM temenin_private.order_journal GROUP BY id HAVING sum(debit) <> sum(credit)) THEN
    RAISE EXCEPTION 'unbalanced journal';
  END IF;
END $$;

SELECT set_config('request.jwt.claims', '{"role":"temenin_customer","sub":"00000000-0000-0000-0000-000000000003"}', true);
SET LOCAL ROLE temenin_customer;
DO $$
DECLARE report jsonb := temenin_api.order_accounting_report(NULL, 101);
BEGIN
  IF jsonb_array_length(report -> 'transactions') IS DISTINCT FROM 1
    OR report #>> '{transactions,0,order_ref}' IS DISTINCT FROM 'order-2'
    OR report #>> '{transactions,0,app_fee}' IS DISTINCT FROM '40000'
    OR report #>> '{transactions,0,evidence}' IS NOT NULL
    OR report #>> '{transactions,0,recorded_by}' IS NOT NULL THEN
    RAISE EXCEPTION 'partner scope failed: %', report;
  END IF;
  BEGIN
    PERFORM email FROM temenin_api.admin_partner_report_access;
    RAISE EXCEPTION 'customer could read linked account emails';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM temenin_api.record_order_transaction('payment', 'order-intrusion', 101, 10000, 'receipt-intrusion', DATE '2025-01-01', NULL);
    RAISE EXCEPTION 'customer was allowed to post a journal';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
