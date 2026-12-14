-- Consolidated clean-install schema for Temenin.
-- Generated from the inspected schema-only snapshot; no application rows are included.

DO $temenin_roles$
DECLARE
  role_name text;
  role_login boolean;
  role_inherit boolean;
BEGIN
  FOR role_name, role_login, role_inherit IN
    SELECT * FROM (VALUES
      ('temenin_owner', false, false),
      ('temenin_authenticator', true, false),
      ('temenin_anon', false, true),
      ('temenin_auth', false, true),
      ('temenin_customer', false, true),
      ('temenin_admin', false, true)
    ) AS expected(name, can_login, can_inherit)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'CREATE ROLE %I %s %s NOCREATEDB NOCREATEROLE NOSUPERUSER NOBYPASSRLS',
        role_name,
        CASE WHEN role_login THEN 'LOGIN' ELSE 'NOLOGIN' END,
        CASE WHEN role_inherit THEN 'INHERIT' ELSE 'NOINHERIT' END
      );
    ELSIF EXISTS (
      SELECT 1 FROM pg_roles
      WHERE rolname = role_name
        AND (rolcanlogin IS DISTINCT FROM role_login
          OR rolinherit IS DISTINCT FROM role_inherit
          OR rolcreatedb OR rolcreaterole OR rolsuper OR rolreplication OR rolbypassrls)
    ) THEN
      RAISE EXCEPTION 'Existing role % has incompatible privileges', role_name;
    END IF;
  END LOOP;
END
$temenin_roles$;

GRANT temenin_anon, temenin_auth, temenin_customer, temenin_admin TO temenin_authenticator;
--
-- PostgreSQL database dump
--


-- Dumped from database version 18.7 (Debian 18.7-1.pgdg13+5)
-- Dumped by pg_dump version 18.7 (Debian 18.7-1.pgdg13+5)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

CREATE SCHEMA temenin_api AUTHORIZATION temenin_owner;
CREATE SCHEMA temenin_private AUTHORIZATION temenin_owner;
SET LOCAL ROLE temenin_owner;

--
-- Name: categories; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.categories (
    id text NOT NULL,
    name text NOT NULL,
    color text NOT NULL,
    foreground text NOT NULL,
    icon_markup text DEFAULT ''::text NOT NULL,
    display_order smallint NOT NULL,
    CONSTRAINT categories_color_check CHECK ((color ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT categories_foreground_check CHECK ((foreground ~ '^#[0-9A-Fa-f]{6}$'::text))
);


--
-- Name: customers; Type: TABLE; Schema: temenin_api; Owner: -
--

CREATE TABLE temenin_api.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT customers_email_check CHECK ((email = lower(email))),
    CONSTRAINT customers_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120)))
);


--
-- Name: customer_profiles; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.customer_profiles (
    customer_id uuid NOT NULL,
    full_address text NOT NULL,
    postal_code text NOT NULL,
    province text NOT NULL,
    city text NOT NULL,
    district text NOT NULL,
    village text NOT NULL,
    ktp_storage_key uuid NOT NULL,
    ktp_mime text NOT NULL,
    photo_storage_keys uuid[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    verified_at timestamp with time zone,
    CONSTRAINT customer_profiles_city_check CHECK (((length(TRIM(BOTH FROM city)) >= 1) AND (length(TRIM(BOTH FROM city)) <= 100))),
    CONSTRAINT customer_profiles_district_check CHECK (((length(TRIM(BOTH FROM district)) >= 1) AND (length(TRIM(BOTH FROM district)) <= 100))),
    CONSTRAINT customer_profiles_full_address_check CHECK (((length(TRIM(BOTH FROM full_address)) >= 1) AND (length(TRIM(BOTH FROM full_address)) <= 500))),
    CONSTRAINT customer_profiles_ktp_mime_check CHECK ((ktp_mime = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))),
    CONSTRAINT customer_profiles_photo_storage_keys_check CHECK (((cardinality(photo_storage_keys) = 3) AND (array_position(photo_storage_keys, NULL::uuid) IS NULL))),
    CONSTRAINT customer_profiles_postal_code_check CHECK ((postal_code ~ '^[0-9]{5}$'::text)),
    CONSTRAINT customer_profiles_province_check CHECK (((length(TRIM(BOTH FROM province)) >= 1) AND (length(TRIM(BOTH FROM province)) <= 100))),
    CONSTRAINT customer_profiles_village_check CHECK (((length(TRIM(BOTH FROM village)) >= 1) AND (length(TRIM(BOTH FROM village)) <= 100)))
);


--
-- Name: fee_settings; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.fee_settings (
    id integer NOT NULL,
    app_fee_type text DEFAULT 'percent'::text NOT NULL,
    app_fee_value numeric DEFAULT 0 NOT NULL,
    CONSTRAINT fee_settings_check CHECK ((((app_fee_type = 'percent'::text) AND ((app_fee_value >= (0)::numeric) AND (app_fee_value <= (100)::numeric)) AND (app_fee_value = round(app_fee_value, 2))) OR ((app_fee_type = 'fixed'::text) AND ((app_fee_value >= (0)::numeric) AND (app_fee_value <= (2147483647)::numeric)) AND (app_fee_value = trunc(app_fee_value))))),
    CONSTRAINT fee_settings_id_check CHECK ((id = 1))
);


--
-- Name: partner_categories; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.partner_categories (
    partner_id integer NOT NULL,
    category_id text NOT NULL
);


--
-- Name: partner_accounts; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.partner_accounts (
    partner_id integer NOT NULL,
    customer_id uuid NOT NULL
);


--
-- Name: talents; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.talents (
    id integer CONSTRAINT partners_id_not_null NOT NULL,
    name text CONSTRAINT partners_name_not_null NOT NULL,
    image_url text,
    gender text CONSTRAINT partners_gender_not_null NOT NULL,
    rating numeric(2,1) CONSTRAINT partners_rating_not_null NOT NULL,
    review_count integer CONSTRAINT partners_review_count_not_null NOT NULL,
    review_count_label text CONSTRAINT partners_review_count_label_not_null NOT NULL,
    hourly_price integer CONSTRAINT partners_hourly_price_not_null NOT NULL,
    city text CONSTRAINT partners_city_not_null NOT NULL,
    distance_km numeric(4,1) CONSTRAINT partners_distance_km_not_null NOT NULL,
    online boolean CONSTRAINT partners_online_not_null NOT NULL,
    age smallint CONSTRAINT partners_age_not_null NOT NULL,
    languages text CONSTRAINT partners_languages_not_null NOT NULL,
    completed_activities integer CONSTRAINT partners_completed_activities_not_null NOT NULL,
    biography text CONSTRAINT partners_biography_not_null NOT NULL,
    active boolean CONSTRAINT partners_active_not_null NOT NULL,
    verified boolean CONSTRAINT partners_verified_not_null NOT NULL,
    height_cm smallint,
    weight_kg smallint,
    hobbies text[] DEFAULT '{}'::text[] CONSTRAINT partners_hobbies_not_null NOT NULL,
    gallery_urls text[] DEFAULT '{}'::text[] CONSTRAINT partners_gallery_urls_not_null NOT NULL,
    uuid uuid DEFAULT gen_random_uuid() NOT NULL,
    schedule_gap_hours smallint DEFAULT 2 NOT NULL,
    CONSTRAINT partners_age_check CHECK (((age >= 18) AND (age <= 120))),
    CONSTRAINT partners_completed_activities_check CHECK ((completed_activities >= 0)),
    CONSTRAINT partners_distance_km_check CHECK ((distance_km >= (0)::numeric)),
    CONSTRAINT partners_gallery_urls_check CHECK (((cardinality(gallery_urls) <= 8) AND (array_position(gallery_urls, NULL::text) IS NULL) AND (array_to_string(gallery_urls, '|'::text) ~ '^(/images/[A-Za-z0-9/_-]+[.](jpg|webp)([|]/images/[A-Za-z0-9/_-]+[.](jpg|webp))*)?$'::text))),
    CONSTRAINT partners_height_cm_check CHECK (((height_cm >= 100) AND (height_cm <= 250))),
    CONSTRAINT partners_hobbies_check CHECK (((cardinality(hobbies) <= 12) AND (array_position(hobbies, NULL::text) IS NULL))),
    CONSTRAINT partners_hourly_price_check CHECK ((hourly_price > 0)),
    CONSTRAINT partners_image_url_check CHECK (((image_url IS NULL) OR ((image_url ~~ '/images/%'::text) AND (image_url ~ '[.](jpg|webp)$'::text)))),
    CONSTRAINT partners_rating_check CHECK (((rating >= (0)::numeric) AND (rating <= (5)::numeric))),
    CONSTRAINT partners_review_count_check CHECK ((review_count >= 0)),
    CONSTRAINT partners_weight_kg_check CHECK (((weight_kg >= 25) AND (weight_kg <= 300))),
    CONSTRAINT talents_schedule_gap_hours_check CHECK (((schedule_gap_hours >= 2) AND (schedule_gap_hours <= 24)))
);


--
-- Name: orders; Type: TABLE; Schema: temenin_api; Owner: -
--

CREATE TABLE temenin_api.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    partner_id integer NOT NULL,
    service_request text NOT NULL,
    service_date date NOT NULL,
    start_time time without time zone NOT NULL,
    duration_hours smallint NOT NULL,
    meeting_place text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'menunggu_admin'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    start_requested_at timestamp with time zone,
    started_at timestamp with time zone,
    hourly_rate_snapshot integer,
    earning_amount_snapshot integer,
    CONSTRAINT orders_duration_hours_check CHECK (((duration_hours >= 1) AND (duration_hours <= 24))),
    CONSTRAINT orders_meeting_place_check CHECK (((length(TRIM(BOTH FROM meeting_place)) >= 1) AND (length(TRIM(BOTH FROM meeting_place)) <= 500))),
    CONSTRAINT orders_note_check CHECK ((length(note) <= 2000)),
    CONSTRAINT orders_service_request_check CHECK (((length(TRIM(BOTH FROM service_request)) >= 1) AND (length(TRIM(BOTH FROM service_request)) <= 500))),
    CONSTRAINT orders_status_check CHECK ((status = ANY (ARRAY['menunggu_admin'::text, 'dikonfirmasi_admin'::text, 'berjalan'::text, 'selesai'::text, 'ditolak_admin'::text, 'dibatalkan_customer'::text]))),
    CONSTRAINT production_orders_earning_snapshot_check CHECK ((((hourly_rate_snapshot IS NULL) AND (earning_amount_snapshot IS NULL)) OR ((hourly_rate_snapshot IS NOT NULL) AND (earning_amount_snapshot IS NOT NULL) AND (hourly_rate_snapshot > 0) AND (earning_amount_snapshot > 0) AND ((earning_amount_snapshot)::bigint = ((hourly_rate_snapshot)::bigint * duration_hours)))))
);


--
-- Name: talent_applications; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.talent_applications (
    id uuid NOT NULL,
    customer_id uuid NOT NULL,
    full_name text NOT NULL,
    phone text NOT NULL,
    age smallint NOT NULL,
    height_cm smallint NOT NULL,
    weight_kg smallint NOT NULL,
    hobbies text[] NOT NULL,
    ktp_storage_key text,
    ktp_mime text,
    photo_storage_keys text[] NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    partner_id integer,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_at timestamp with time zone,
    approval_email_sent_at timestamp with time zone,
    date_of_birth date,
    full_address text,
    province text,
    city text,
    district text,
    village text,
    postal_code text,
    CONSTRAINT talent_applications_address_fields_check CHECK ((((full_address IS NULL) AND (province IS NULL) AND (city IS NULL) AND (district IS NULL) AND (village IS NULL) AND (postal_code IS NULL)) OR ((full_address IS NOT NULL) AND ((length(TRIM(BOTH FROM full_address)) >= 1) AND (length(TRIM(BOTH FROM full_address)) <= 500)) AND (province IS NOT NULL) AND ((length(TRIM(BOTH FROM province)) >= 1) AND (length(TRIM(BOTH FROM province)) <= 100)) AND (city IS NOT NULL) AND ((length(TRIM(BOTH FROM city)) >= 1) AND (length(TRIM(BOTH FROM city)) <= 100)) AND (district IS NOT NULL) AND ((length(TRIM(BOTH FROM district)) >= 1) AND (length(TRIM(BOTH FROM district)) <= 100)) AND (village IS NOT NULL) AND ((length(TRIM(BOTH FROM village)) >= 1) AND (length(TRIM(BOTH FROM village)) <= 100)) AND (postal_code IS NOT NULL) AND (postal_code ~ '^[0-9]{5}$'::text)))),
    CONSTRAINT talent_applications_age_check CHECK (((age >= 18) AND (age <= 120))),
    CONSTRAINT talent_applications_full_name_check CHECK (((length(TRIM(BOTH FROM full_name)) >= 1) AND (length(TRIM(BOTH FROM full_name)) <= 120))),
    CONSTRAINT talent_applications_height_cm_check CHECK (((height_cm >= 100) AND (height_cm <= 250))),
    CONSTRAINT talent_applications_hobbies_check CHECK ((((cardinality(hobbies) >= 1) AND (cardinality(hobbies) <= 12)) AND (array_position(hobbies, NULL::text) IS NULL))),
    CONSTRAINT talent_applications_ktp_mime_check CHECK (((ktp_mime IS NULL) OR (ktp_mime = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])))),
    CONSTRAINT talent_applications_ktp_storage_key_check CHECK (((ktp_storage_key IS NULL) OR (ktp_storage_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text))),
    CONSTRAINT talent_applications_phone_check CHECK ((phone ~ '^[+][1-9][0-9]{7,14}$'::text)),
    CONSTRAINT talent_applications_photo_storage_keys_check CHECK ((((cardinality(photo_storage_keys) >= 1) AND (cardinality(photo_storage_keys) <= 3)) AND (array_position(photo_storage_keys, NULL::text) IS NULL) AND (array_to_string(photo_storage_keys, '|'::text) ~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})([|][0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){0,2}$'::text))),
    CONSTRAINT talent_applications_state_check CHECK ((((status = 'pending'::text) AND (ktp_storage_key IS NOT NULL) AND (ktp_mime IS NOT NULL) AND (partner_id IS NULL) AND (approved_at IS NULL) AND (approval_email_sent_at IS NULL)) OR ((status = 'rejected'::text) AND (partner_id IS NULL) AND (approved_at IS NULL) AND (approval_email_sent_at IS NULL) AND (((ktp_storage_key IS NULL) AND (ktp_mime IS NULL)) OR ((ktp_storage_key IS NOT NULL) AND (ktp_mime IS NOT NULL)))) OR ((status = 'approved'::text) AND (partner_id IS NOT NULL) AND (approved_at IS NOT NULL) AND (((ktp_storage_key IS NULL) AND (ktp_mime IS NULL)) OR ((ktp_storage_key IS NOT NULL) AND (ktp_mime IS NOT NULL)))))),
    CONSTRAINT talent_applications_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]))),
    CONSTRAINT talent_applications_weight_kg_check CHECK (((weight_kg >= 25) AND (weight_kg <= 300)))
);


--
-- Name: admins; Type: TABLE; Schema: temenin_api; Owner: -
--

CREATE TABLE temenin_api.admins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    password_hash text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admins_email_check CHECK ((email = lower(email))),
    CONSTRAINT admins_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT admins_password_hash_check CHECK (((password_hash IS NULL) OR (password_hash ~~ '$scrypt$16384$8$1$%'::text)))
);


--
-- Name: admin_login_attempts; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.admin_login_attempts (
    email text NOT NULL,
    window_started_at timestamp with time zone DEFAULT now() NOT NULL,
    attempts smallint DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    source text DEFAULT 'unknown'::text NOT NULL,
    CONSTRAINT admin_login_attempts_attempts_check CHECK (((attempts >= 0) AND (attempts <= 5))),
    CONSTRAINT admin_login_attempts_email_check CHECK (((email = lower(email)) AND (length(email) <= 254))),
    CONSTRAINT admin_login_attempts_source_check CHECK (((length(source) >= 1) AND (length(source) <= 100)))
);


--
-- Name: order_transactions; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.order_transactions (
    id bigint NOT NULL,
    order_ref text NOT NULL,
    partner_id integer NOT NULL,
    kind text NOT NULL,
    amount integer NOT NULL,
    app_fee integer NOT NULL,
    fee_type text,
    fee_value numeric,
    evidence text NOT NULL,
    effective_date date NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    admin_id uuid,
    reverses bigint,
    cash_received boolean DEFAULT true NOT NULL,
    CONSTRAINT order_transactions_amount_check CHECK ((amount > 0)),
    CONSTRAINT order_transactions_check CHECK ((((app_fee >= 0) AND (app_fee <= amount)) AND ((kind <> 'payout'::text) OR (app_fee = 0)))),
    CONSTRAINT order_transactions_kind_check CHECK ((kind = ANY (ARRAY['payment'::text, 'earning'::text, 'collection'::text, 'refund'::text, 'payout'::text])))
);


--
-- Name: order_transactions_id_seq; Type: SEQUENCE; Schema: temenin_private; Owner: -
--

ALTER TABLE temenin_private.order_transactions ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME temenin_private.order_transactions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: otp_challenges; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.otp_challenges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role text NOT NULL,
    email text NOT NULL,
    name text,
    code_hash text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    consumed_at timestamp with time zone,
    CONSTRAINT otp_challenges_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT otp_challenges_code_hash_check CHECK ((code_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT otp_challenges_max_attempts_check CHECK (((max_attempts >= 1) AND (max_attempts <= 20))),
    CONSTRAINT otp_challenges_role_check CHECK ((role = ANY (ARRAY['customer'::text, 'admin'::text])))
);


--
-- Name: partners_id_seq; Type: SEQUENCE; Schema: temenin_private; Owner: -
--

ALTER TABLE temenin_private.talents ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME temenin_private.partners_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: sessions; Type: TABLE; Schema: temenin_private; Owner: -
--

CREATE TABLE temenin_private.sessions (
    token_hash text NOT NULL,
    role text NOT NULL,
    customer_id uuid,
    admin_id uuid,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT sessions_check CHECK ((((role = 'customer'::text) AND (customer_id IS NOT NULL) AND (admin_id IS NULL)) OR ((role = 'admin'::text) AND (admin_id IS NOT NULL) AND (customer_id IS NULL)))),
    CONSTRAINT sessions_role_check CHECK ((role = ANY (ARRAY['customer'::text, 'admin'::text]))),
    CONSTRAINT sessions_token_hash_check CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: admins admins_email_key; Type: CONSTRAINT; Schema: temenin_api; Owner: -
--

ALTER TABLE ONLY temenin_api.admins
    ADD CONSTRAINT admins_email_key UNIQUE (email);


--
-- Name: admins admins_pkey; Type: CONSTRAINT; Schema: temenin_api; Owner: -
--

ALTER TABLE ONLY temenin_api.admins
    ADD CONSTRAINT admins_pkey PRIMARY KEY (id);


--
-- Name: customers customers_email_key; Type: CONSTRAINT; Schema: temenin_api; Owner: -
--

ALTER TABLE ONLY temenin_api.customers
    ADD CONSTRAINT customers_email_key UNIQUE (email);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: temenin_api; Owner: -
--

ALTER TABLE ONLY temenin_api.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: temenin_api; Owner: -
--

ALTER TABLE ONLY temenin_api.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: admin_login_attempts admin_login_attempts_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.admin_login_attempts
    ADD CONSTRAINT admin_login_attempts_pkey PRIMARY KEY (email, source);


--
-- Name: categories categories_display_order_key; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.categories
    ADD CONSTRAINT categories_display_order_key UNIQUE (display_order);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: customer_profiles customer_profiles_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.customer_profiles
    ADD CONSTRAINT customer_profiles_pkey PRIMARY KEY (customer_id);


--
-- Name: fee_settings fee_settings_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.fee_settings
    ADD CONSTRAINT fee_settings_pkey PRIMARY KEY (id);


--
-- Name: order_transactions order_transactions_evidence_key; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.order_transactions
    ADD CONSTRAINT order_transactions_evidence_key UNIQUE (evidence);


--
-- Name: order_transactions order_transactions_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.order_transactions
    ADD CONSTRAINT order_transactions_pkey PRIMARY KEY (id);


--
-- Name: order_transactions order_transactions_reverses_key; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.order_transactions
    ADD CONSTRAINT order_transactions_reverses_key UNIQUE (reverses);


--
-- Name: otp_challenges otp_challenges_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.otp_challenges
    ADD CONSTRAINT otp_challenges_pkey PRIMARY KEY (id);


--
-- Name: partner_accounts partner_accounts_customer_id_key; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.partner_accounts
    ADD CONSTRAINT partner_accounts_customer_id_key UNIQUE (customer_id);


--
-- Name: partner_accounts partner_accounts_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.partner_accounts
    ADD CONSTRAINT partner_accounts_pkey PRIMARY KEY (partner_id);


--
-- Name: partner_categories partner_categories_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.partner_categories
    ADD CONSTRAINT partner_categories_pkey PRIMARY KEY (partner_id, category_id);


--
-- Name: talents partners_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.talents
    ADD CONSTRAINT partners_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (token_hash);


--
-- Name: talent_applications talent_applications_customer_id_key; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.talent_applications
    ADD CONSTRAINT talent_applications_customer_id_key UNIQUE (customer_id);


--
-- Name: talent_applications talent_applications_partner_id_key; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.talent_applications
    ADD CONSTRAINT talent_applications_partner_id_key UNIQUE (partner_id);


--
-- Name: talent_applications talent_applications_pkey; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.talent_applications
    ADD CONSTRAINT talent_applications_pkey PRIMARY KEY (id);


--
-- Name: talents talents_uuid_unique; Type: CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.talents
    ADD CONSTRAINT talents_uuid_unique UNIQUE (uuid);


--
-- Name: production_orders_created_idx; Type: INDEX; Schema: temenin_api; Owner: -
--

CREATE INDEX production_orders_created_idx ON temenin_api.orders USING btree (created_at DESC);


--
-- Name: production_orders_customer_created_idx; Type: INDEX; Schema: temenin_api; Owner: -
--

CREATE INDEX production_orders_customer_created_idx ON temenin_api.orders USING btree (customer_id, created_at DESC);


--
-- Name: production_orders_one_active_per_customer_idx; Type: INDEX; Schema: temenin_api; Owner: -
--

CREATE UNIQUE INDEX production_orders_one_active_per_customer_idx ON temenin_api.orders USING btree (customer_id) WHERE (status <> ALL (ARRAY['selesai'::text, 'ditolak_admin'::text, 'dibatalkan_customer'::text]));


--
-- Name: production_orders_partner_date_idx; Type: INDEX; Schema: temenin_api; Owner: -
--

CREATE INDEX production_orders_partner_date_idx ON temenin_api.orders USING btree (partner_id, service_date DESC, start_time DESC);


--
-- Name: order_transactions_one_earning_per_order; Type: INDEX; Schema: temenin_private; Owner: -
--

CREATE UNIQUE INDEX order_transactions_one_earning_per_order ON temenin_private.order_transactions USING btree (order_ref) WHERE (kind = 'earning'::text);


--
-- Name: order_transactions_order; Type: INDEX; Schema: temenin_private; Owner: -
--

CREATE INDEX order_transactions_order ON temenin_private.order_transactions USING btree (order_ref, id);


--
-- Name: order_transactions_partner; Type: INDEX; Schema: temenin_private; Owner: -
--

CREATE INDEX order_transactions_partner ON temenin_private.order_transactions USING btree (partner_id, id DESC);


--
-- Name: otp_challenges_email_created_idx; Type: INDEX; Schema: temenin_private; Owner: -
--

CREATE INDEX otp_challenges_email_created_idx ON temenin_private.otp_challenges USING btree (role, email, created_at DESC);


--
-- Name: orders orders_customer_id_fkey; Type: FK CONSTRAINT; Schema: temenin_api; Owner: -
--

ALTER TABLE ONLY temenin_api.orders
    ADD CONSTRAINT orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES temenin_api.customers(id) ON DELETE RESTRICT;


--
-- Name: orders orders_partner_id_fkey; Type: FK CONSTRAINT; Schema: temenin_api; Owner: -
--

ALTER TABLE ONLY temenin_api.orders
    ADD CONSTRAINT orders_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES temenin_private.talents(id) ON DELETE RESTRICT;


--
-- Name: customer_profiles customer_profiles_customer_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.customer_profiles
    ADD CONSTRAINT customer_profiles_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES temenin_api.customers(id) ON DELETE CASCADE;


--
-- Name: order_transactions order_transactions_admin_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.order_transactions
    ADD CONSTRAINT order_transactions_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES temenin_api.admins(id);


--
-- Name: order_transactions order_transactions_partner_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.order_transactions
    ADD CONSTRAINT order_transactions_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES temenin_private.talents(id);


--
-- Name: order_transactions order_transactions_reverses_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.order_transactions
    ADD CONSTRAINT order_transactions_reverses_fkey FOREIGN KEY (reverses) REFERENCES temenin_private.order_transactions(id);


--
-- Name: partner_accounts partner_accounts_customer_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.partner_accounts
    ADD CONSTRAINT partner_accounts_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES temenin_api.customers(id);


--
-- Name: partner_accounts partner_accounts_partner_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.partner_accounts
    ADD CONSTRAINT partner_accounts_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES temenin_private.talents(id);


--
-- Name: partner_categories partner_categories_category_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.partner_categories
    ADD CONSTRAINT partner_categories_category_id_fkey FOREIGN KEY (category_id) REFERENCES temenin_private.categories(id) ON DELETE CASCADE;


--
-- Name: partner_categories partner_categories_partner_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.partner_categories
    ADD CONSTRAINT partner_categories_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES temenin_private.talents(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_admin_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.sessions
    ADD CONSTRAINT sessions_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES temenin_api.admins(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_customer_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.sessions
    ADD CONSTRAINT sessions_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES temenin_api.customers(id) ON DELETE CASCADE;


--
-- Name: talent_applications talent_applications_customer_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.talent_applications
    ADD CONSTRAINT talent_applications_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES temenin_api.customers(id) ON DELETE RESTRICT;


--
-- Name: talent_applications talent_applications_partner_id_fkey; Type: FK CONSTRAINT; Schema: temenin_private; Owner: -
--

ALTER TABLE ONLY temenin_private.talent_applications
    ADD CONSTRAINT talent_applications_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES temenin_private.talents(id) ON DELETE RESTRICT;


--
-- Name: admin_customer_profile_files(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.admin_customer_profile_files(p_customer_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $$
DECLARE
  files jsonb;
BEGIN
  SELECT jsonb_build_object(
    'ktp_storage_key', p.ktp_storage_key,
    'ktp_mime', p.ktp_mime,
    'photo_storage_keys', p.photo_storage_keys
  ) INTO files
  FROM temenin_private.customer_profiles p
  JOIN temenin_api.customers c ON c.id = p.customer_id
  WHERE p.customer_id = p_customer_id;
  IF files IS NULL THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_profile_not_found'; END IF;
  RETURN files;
END;
$$;


--
-- Name: admin_update_customer(uuid, text, text, text, text, text, text, text, boolean, uuid, text, boolean, uuid[]); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.admin_update_customer(p_customer_id uuid, p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
DECLARE
  previous_ktp uuid;
  previous_ktp_mime text;
  previous_photos uuid[];
BEGIN
  IF p_customer_id IS NULL OR p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120
    OR p_full_address IS NULL OR length(trim(p_full_address)) NOT BETWEEN 1 AND 500
    OR p_postal_code IS NULL OR p_postal_code !~ '^[0-9]{5}$'
    OR p_province IS NULL OR length(trim(p_province)) NOT BETWEEN 1 AND 100
    OR p_city IS NULL OR length(trim(p_city)) NOT BETWEEN 1 AND 100
    OR p_district IS NULL OR length(trim(p_district)) NOT BETWEEN 1 AND 100
    OR p_village IS NULL OR length(trim(p_village)) NOT BETWEEN 1 AND 100
    OR p_replace_ktp IS NULL OR p_replace_photos IS NULL
    OR (p_replace_ktp AND (p_ktp_storage_key IS NULL OR p_ktp_mime IS NULL
      OR p_ktp_mime NOT IN ('image/jpeg', 'image/png', 'image/webp')))
    OR (NOT p_replace_ktp AND (p_ktp_storage_key IS NOT NULL OR p_ktp_mime IS NOT NULL))
    OR (p_replace_photos AND (p_photo_storage_keys IS NULL OR cardinality(p_photo_storage_keys) <> 3
      OR array_position(p_photo_storage_keys, NULL) IS NOT NULL))
    OR (NOT p_replace_photos AND p_photo_storage_keys IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid customer profile' USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM temenin_api.customers
  WHERE id = p_customer_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_not_found'; END IF;

  IF (NOT p_replace_ktp OR NOT p_replace_photos) AND NOT EXISTS (
      SELECT 1 FROM temenin_private.customer_profiles WHERE customer_id = p_customer_id
    ) THEN
    RAISE EXCEPTION 'customer KTP and three photos are required' USING ERRCODE = '22023';
  END IF;

  SELECT ktp_storage_key, ktp_mime, photo_storage_keys
  INTO previous_ktp, previous_ktp_mime, previous_photos
  FROM temenin_private.customer_profiles
  WHERE customer_id = p_customer_id;

  UPDATE temenin_api.customers SET name = trim(p_name) WHERE id = p_customer_id;

  INSERT INTO temenin_private.customer_profiles (
    customer_id, full_address, postal_code, province, city, district, village,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    p_customer_id, trim(p_full_address), p_postal_code, trim(p_province), trim(p_city), trim(p_district), trim(p_village),
    CASE WHEN p_replace_ktp THEN p_ktp_storage_key ELSE previous_ktp END,
    CASE WHEN p_replace_ktp THEN p_ktp_mime ELSE previous_ktp_mime END,
    CASE WHEN p_replace_photos THEN p_photo_storage_keys ELSE previous_photos END
  )
  ON CONFLICT (customer_id) DO UPDATE SET
    full_address = EXCLUDED.full_address,
    postal_code = EXCLUDED.postal_code,
    province = EXCLUDED.province,
    city = EXCLUDED.city,
    district = EXCLUDED.district,
    village = EXCLUDED.village,
    ktp_storage_key = CASE WHEN p_replace_ktp THEN EXCLUDED.ktp_storage_key ELSE customer_profiles.ktp_storage_key END,
    ktp_mime = CASE WHEN p_replace_ktp THEN EXCLUDED.ktp_mime ELSE customer_profiles.ktp_mime END,
    photo_storage_keys = CASE WHEN p_replace_photos THEN EXCLUDED.photo_storage_keys ELSE customer_profiles.photo_storage_keys END,
    updated_at = now();

  RETURN jsonb_build_object(
    'old_ktp_storage_key', previous_ktp,
    'old_photo_storage_keys', coalesce(previous_photos, '{}'::uuid[])
  );
END;
$_$;


--
-- Name: approve_talent_application(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.approve_talent_application(p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $$
DECLARE
  application temenin_private.talent_applications;
  application_email text;
  new_partner_id integer;
  photo_urls text[];
BEGIN
  SELECT a.* INTO application
  FROM temenin_private.talent_applications a
  JOIN temenin_api.customers c ON c.id = a.customer_id
  WHERE a.id = p_id
  FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'application_not_found'; END IF;

  SELECT c.email INTO application_email
  FROM temenin_api.customers c
  WHERE c.id = application.customer_id;

  IF application.status = 'approved' THEN
    RETURN jsonb_build_object(
      'email', application_email, 'full_name', application.full_name,
      'partner_id', application.partner_id, 'email_sent', application.approval_email_sent_at IS NOT NULL,
      'ktp_storage_key', application.ktp_storage_key
    );
  END IF;

  IF EXISTS (SELECT 1 FROM temenin_private.partner_accounts WHERE customer_id = application.customer_id) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'customer_already_linked';
  END IF;

  INSERT INTO temenin_private.talents (
    name, image_url, gender, rating, review_count, review_count_label, hourly_price,
    city, distance_km, online, age, languages, completed_activities, biography,
    active, verified, height_cm, weight_kg, hobbies, gallery_urls
  ) VALUES (
    application.full_name, NULL, 'Belum diisi', 0, 0, '0 ulasan', 75000,
    application.city, 0, false, application.age, 'Belum diisi', 0,
    'Profil talent sedang dilengkapi oleh admin.', false, false,
    application.height_cm, application.weight_kg, application.hobbies, '{}'
  ) RETURNING id INTO new_partner_id;

  SELECT array_agg(
    format('/images/talents/%s/%s/%s.webp', new_partner_id, application.id, item.storage_key)
    ORDER BY item.position
  )
  INTO photo_urls
  FROM unnest(application.photo_storage_keys) WITH ORDINALITY AS item(storage_key, position);

  UPDATE temenin_private.talents
  SET image_url = photo_urls[1], gallery_urls = photo_urls
  WHERE id = new_partner_id;
  PERFORM temenin_api.link_partner_account(new_partner_id, application_email);

  UPDATE temenin_private.talent_applications
  SET status = 'approved', partner_id = new_partner_id, approved_at = now()
  WHERE id = application.id;

  RETURN jsonb_build_object(
    'email', application_email, 'full_name', application.full_name,
    'partner_id', new_partner_id, 'email_sent', false,
    'ktp_storage_key', application.ktp_storage_key
  );
END;
$$;


--
-- Name: cancel_otp(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.cancel_otp(p_challenge_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
    AS $$
  UPDATE temenin_private.otp_challenges SET consumed_at = now()
  WHERE id = p_challenge_id AND consumed_at IS NULL
$$;


--
-- Name: clear_admin_login_attempts(text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.clear_admin_login_attempts(p_email text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
    AS $$
  DELETE FROM temenin_private.admin_login_attempts WHERE email = lower(trim(p_email))
$$;


--
-- Name: clear_talent_application_ktp(uuid, text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.clear_talent_application_ktp(p_id uuid, p_storage_key text) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
    AS $$
  UPDATE temenin_private.talent_applications
  SET ktp_storage_key = NULL, ktp_mime = NULL
  WHERE id = p_id AND status = 'approved' AND ktp_storage_key = p_storage_key
  RETURNING true
$$;


--
-- Name: create_customer_order(integer, text, date, time without time zone, smallint, text, text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.create_customer_order(p_partner_id integer, p_service_request text, p_service_date date, p_start_time time without time zone, p_duration_hours smallint, p_meeting_place text, p_note text) RETURNS TABLE(id uuid, status text, created_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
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
$_$;


--
-- Name: create_session(text, uuid, text, integer); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.create_session(p_role text, p_user_id uuid, p_token_hash text, p_ttl_seconds integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('customer', 'admin') OR p_token_hash IS NULL
     OR p_token_hash !~ '^[0-9a-f]{64}$'
     OR p_ttl_seconds NOT BETWEEN 300 AND 2592000 THEN
    RAISE EXCEPTION 'invalid session request' USING ERRCODE = '22023';
  END IF;

  DELETE FROM temenin_private.sessions
  WHERE expires_at < now() OR revoked_at < now() - interval '1 day';

  IF p_role = 'customer' AND EXISTS (
    SELECT 1 FROM temenin_api.customers WHERE id = p_user_id AND active
  ) THEN
    INSERT INTO temenin_private.sessions (token_hash, role, customer_id, expires_at)
    VALUES (p_token_hash, p_role, p_user_id, now() + make_interval(secs => p_ttl_seconds));
  ELSIF p_role = 'admin' AND EXISTS (
    SELECT 1 FROM temenin_api.admins WHERE id = p_user_id AND active
  ) THEN
    INSERT INTO temenin_private.sessions (token_hash, role, admin_id, expires_at)
    VALUES (p_token_hash, p_role, p_user_id, now() + make_interval(secs => p_ttl_seconds));
  ELSE
    RETURN jsonb_build_object('ok', false);
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$_$;


--
-- Name: guard_production_order_update(); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.guard_production_order_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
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


--
-- Name: link_partner_account(integer, text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.link_partner_account(p_partner_id integer, p_email text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  v_customer uuid;
BEGIN
  SELECT id INTO v_customer FROM temenin_api.customers WHERE email = lower(trim(p_email)) AND active;
  IF v_customer IS NULL OR NOT EXISTS (SELECT FROM temenin_private.talents WHERE id = p_partner_id) THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'account_not_found';
  END IF;
  INSERT INTO temenin_private.partner_accounts (partner_id, customer_id) VALUES (p_partner_id, v_customer)
  ON CONFLICT (partner_id) DO UPDATE SET customer_id = EXCLUDED.customer_id;
  RETURN true;
END;
$$;


--
-- Name: lookup_admin_password(text, text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.lookup_admin_password(p_email text, p_source text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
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
$_$;


--
-- Name: lookup_session(text, text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.lookup_session(p_role text, p_token_hash text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $$
DECLARE
  principal jsonb;
BEGIN
  IF p_role = 'customer' THEN
    SELECT jsonb_build_object('id', c.id, 'email', c.email, 'name', c.name, 'role', p_role)
    INTO principal
    FROM temenin_private.sessions s
    JOIN temenin_api.customers c ON c.id = s.customer_id
    WHERE s.token_hash = p_token_hash AND s.role = p_role AND s.revoked_at IS NULL
      AND s.expires_at > now() AND c.active;
  ELSIF p_role = 'admin' THEN
    SELECT jsonb_build_object('id', a.id, 'email', a.email, 'name', a.name, 'role', p_role)
    INTO principal
    FROM temenin_private.sessions s
    JOIN temenin_api.admins a ON a.id = s.admin_id
    WHERE s.token_hash = p_token_hash AND s.role = p_role AND s.revoked_at IS NULL
      AND s.expires_at > now() AND a.active;
  END IF;
  RETURN principal;
END;
$$;


--
-- Name: mark_talent_application_email_sent(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.mark_talent_application_email_sent(p_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
    AS $$
  UPDATE temenin_private.talent_applications
  SET approval_email_sent_at = coalesce(approval_email_sent_at, now())
  WHERE id = p_id AND status = 'approved'
$$;


--
-- Name: order_accounting_report(bigint, integer); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.order_accounting_report(p_before bigint DEFAULT NULL::bigint, p_partner_id integer DEFAULT NULL::integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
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


--
-- Name: own_customer_profile_photo_keys(); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.own_customer_profile_photo_keys() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $$
  SELECT unnest(p.photo_storage_keys)
  FROM temenin_private.customer_profiles p
  JOIN temenin_api.customers c ON c.id = p.customer_id AND c.active
  WHERE p.customer_id = temenin_private.request_subject()
$$;


--
-- Name: record_order_transaction(text, text, integer, integer, text, date, bigint); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.record_order_transaction(p_kind text, p_order_ref text, p_partner_id integer, p_amount integer, p_evidence text, p_date date, p_reverses bigint) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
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


--
-- Name: reject_talent_application(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.reject_talent_application(p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $$
DECLARE
  application temenin_private.talent_applications;
BEGIN
  SELECT a.* INTO application
  FROM temenin_private.talent_applications a
  WHERE a.id = p_id
  FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'application_not_found'; END IF;
  IF application.status = 'approved' THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'application_already_approved';
  END IF;

  UPDATE temenin_private.talent_applications
  SET status = 'rejected'
  WHERE id = p_id AND status = 'pending';

  RETURN jsonb_build_object('rejected', true);
END;
$$;


--
-- Name: request_order_start(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.request_order_start(p_order_id uuid) RETURNS TABLE(id uuid, status text, start_requested_at timestamp with time zone, customer_id uuid, partner_id integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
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


--
-- Name: request_otp(text, text, text, text, integer, integer, integer, integer); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.request_otp(p_role text, p_email text, p_name text, p_code_hash text, p_ttl_seconds integer, p_resend_seconds integer, p_max_attempts integer, p_max_per_hour integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
DECLARE
  normalized_email text := lower(trim(p_email));
  previous_request timestamptz;
  request_count integer;
  request_limit integer;
  cooldown_seconds integer;
  challenge_id uuid;
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('customer', 'admin') OR normalized_email IS NULL
     OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     OR length(normalized_email) > 254 OR p_code_hash IS NULL
     OR p_code_hash !~ '^[0-9a-f]{64}$' OR p_ttl_seconds IS NULL
     OR p_ttl_seconds NOT BETWEEN 60 AND 900 OR p_resend_seconds IS NULL
     OR p_resend_seconds NOT BETWEEN 30 AND 3600
     OR p_max_attempts IS NULL OR p_max_attempts NOT BETWEEN 1 AND 20
     OR p_max_per_hour IS NULL OR p_max_per_hour NOT BETWEEN 1 AND 20
     OR length(coalesce(p_name, '')) > 120 THEN
    RAISE EXCEPTION 'invalid OTP request' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_role || ':' || normalized_email, 0));
  DELETE FROM temenin_private.otp_challenges WHERE created_at < now() - interval '1 day';

  IF p_role = 'admin' AND NOT EXISTS (
    SELECT 1 FROM temenin_api.admins WHERE email = normalized_email AND active
  ) THEN
    RETURN jsonb_build_object('sent', false);
  END IF;

  IF p_role = 'customer' AND nullif(trim(p_name), '') IS NULL AND NOT EXISTS (
    SELECT 1 FROM temenin_api.customers WHERE email = normalized_email AND active
  ) THEN
    RETURN jsonb_build_object('sent', false);
  END IF;

  -- Keep the RPC compatible; resend timing is fixed below and the hourly limit is capped here.
  request_limit := least(p_max_per_hour, 5);
  SELECT count(*) INTO request_count
  FROM temenin_private.otp_challenges
  WHERE role = p_role AND email = normalized_email AND created_at > now() - interval '1 hour';
  IF request_count >= request_limit THEN
    RETURN jsonb_build_object('sent', false);
  END IF;

  IF request_count > 0 THEN
    SELECT created_at INTO previous_request
    FROM temenin_private.otp_challenges
    WHERE role = p_role AND email = normalized_email
    ORDER BY created_at DESC LIMIT 1;

    cooldown_seconds := CASE request_count
      WHEN 1 THEN 60
      WHEN 2 THEN 180
      ELSE 300
    END;
    IF previous_request > now() - make_interval(secs => cooldown_seconds) THEN
      RETURN jsonb_build_object('sent', false);
    END IF;
  END IF;

  UPDATE temenin_private.otp_challenges
  SET consumed_at = now()
  WHERE role = p_role AND email = normalized_email AND consumed_at IS NULL;

  INSERT INTO temenin_private.otp_challenges (role, email, name, code_hash, max_attempts, expires_at)
  VALUES (p_role, normalized_email, nullif(trim(p_name), ''), p_code_hash, p_max_attempts,
          now() + make_interval(secs => p_ttl_seconds))
  RETURNING id INTO challenge_id;

  RETURN jsonb_build_object('sent', true, 'challenge_id', challenge_id);
END;
$_$;


--
-- Name: respond_order_start(uuid, boolean); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.respond_order_start(p_order_id uuid, p_confirmed boolean) RETURNS TABLE(id uuid, status text, start_requested_at timestamp with time zone, started_at timestamp with time zone, customer_id uuid, partner_id integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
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


--
-- Name: restore_customer(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.restore_customer(p_customer_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'pg_temp'
    AS $$
BEGIN
  UPDATE temenin_api.customers
  SET active = true, deleted_at = NULL
  WHERE id = p_customer_id AND deleted_at IS NOT NULL;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM temenin_api.customers WHERE id = p_customer_id) THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'customer_not_deleted';
    END IF;
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_not_found';
  END IF;
  RETURN true;
END;
$$;


--
-- Name: revoke_session(text, text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.revoke_session(p_role text, p_token_hash text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
    AS $$
  UPDATE temenin_private.sessions SET revoked_at = now()
  WHERE role = p_role AND token_hash = p_token_hash AND revoked_at IS NULL
$$;


--
-- Name: set_partner_categories(integer, text[]); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.set_partner_categories(p_partner_id integer, p_category_ids text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'temenin_api', 'pg_temp'
    AS $$
DECLARE
  v_category_ids text[] := coalesce(p_category_ids, '{}'::text[]);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM temenin_private.talents WHERE id = p_partner_id) THEN
    RAISE EXCEPTION 'partner_not_found' USING ERRCODE = 'PT404';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_category_ids) AS requested(category_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM temenin_private.categories c WHERE c.id = requested.category_id
    )
  ) THEN
    RAISE EXCEPTION 'unknown_category' USING ERRCODE = 'PT422';
  END IF;
  DELETE FROM temenin_private.partner_categories WHERE partner_id = p_partner_id;
  INSERT INTO temenin_private.partner_categories (partner_id, category_id)
  SELECT p_partner_id, requested.category_id FROM unnest(v_category_ids) AS requested(category_id);
END;
$$;


--
-- Name: soft_delete_customer(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.soft_delete_customer(p_customer_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $$
BEGIN
  UPDATE temenin_api.customers
  SET active = false, deleted_at = now()
  WHERE id = p_customer_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'customer_not_found'; END IF;

  UPDATE temenin_private.sessions
  SET revoked_at = now()
  WHERE role = 'customer' AND customer_id = p_customer_id AND revoked_at IS NULL;
  RETURN true;
END;
$$;


--
-- Name: submit_customer_profile(text, text, text, text, text, text, text, boolean, uuid, text, boolean, uuid[]); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.submit_customer_profile(p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
DECLARE
  v_customer_id uuid := temenin_private.request_subject();
  previous_ktp uuid;
  previous_ktp_mime text;
  previous_photos uuid[];
BEGIN
  IF v_customer_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM temenin_api.customers WHERE id = v_customer_id AND active
    ) THEN
    RAISE SQLSTATE '42501' USING MESSAGE = 'customer_unavailable';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120
    OR p_full_address IS NULL OR length(trim(p_full_address)) NOT BETWEEN 1 AND 500
    OR p_postal_code IS NULL OR p_postal_code !~ '^[0-9]{5}$'
    OR p_province IS NULL OR length(trim(p_province)) NOT BETWEEN 1 AND 100
    OR p_city IS NULL OR length(trim(p_city)) NOT BETWEEN 1 AND 100
    OR p_district IS NULL OR length(trim(p_district)) NOT BETWEEN 1 AND 100
    OR p_village IS NULL OR length(trim(p_village)) NOT BETWEEN 1 AND 100
    OR p_replace_ktp IS NULL OR p_replace_photos IS NULL
    OR (p_replace_ktp AND (p_ktp_storage_key IS NULL OR p_ktp_mime IS NULL
      OR p_ktp_mime NOT IN ('image/jpeg', 'image/png', 'image/webp')))
    OR (NOT p_replace_ktp AND (p_ktp_storage_key IS NOT NULL OR p_ktp_mime IS NOT NULL))
    OR (p_replace_photos AND (p_photo_storage_keys IS NULL OR cardinality(p_photo_storage_keys) <> 3
      OR array_position(p_photo_storage_keys, NULL) IS NOT NULL))
    OR (NOT p_replace_photos AND p_photo_storage_keys IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid customer profile' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM temenin_api.customers WHERE id = v_customer_id FOR UPDATE;
  SELECT ktp_storage_key, ktp_mime, photo_storage_keys
  INTO previous_ktp, previous_ktp_mime, previous_photos
  FROM temenin_private.customer_profiles
  WHERE customer_id = v_customer_id
  FOR UPDATE;

  IF (NOT p_replace_ktp OR NOT p_replace_photos) AND previous_ktp IS NULL THEN
    RAISE EXCEPTION 'customer KTP and three photos are required' USING ERRCODE = '22023';
  END IF;

  UPDATE temenin_api.customers SET name = trim(p_name) WHERE id = v_customer_id;

  INSERT INTO temenin_private.customer_profiles (
    customer_id, full_address, postal_code, province, city, district, village,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    v_customer_id, trim(p_full_address), p_postal_code, trim(p_province), trim(p_city), trim(p_district), trim(p_village),
    CASE WHEN p_replace_ktp THEN p_ktp_storage_key ELSE previous_ktp END,
    CASE WHEN p_replace_ktp THEN p_ktp_mime ELSE previous_ktp_mime END,
    CASE WHEN p_replace_photos THEN p_photo_storage_keys ELSE previous_photos END
  )
  ON CONFLICT (customer_id) DO UPDATE SET
    full_address = EXCLUDED.full_address,
    postal_code = EXCLUDED.postal_code,
    province = EXCLUDED.province,
    city = EXCLUDED.city,
    district = EXCLUDED.district,
    village = EXCLUDED.village,
    ktp_storage_key = CASE WHEN p_replace_ktp THEN EXCLUDED.ktp_storage_key ELSE customer_profiles.ktp_storage_key END,
    ktp_mime = CASE WHEN p_replace_ktp THEN EXCLUDED.ktp_mime ELSE customer_profiles.ktp_mime END,
    photo_storage_keys = CASE WHEN p_replace_photos THEN EXCLUDED.photo_storage_keys ELSE customer_profiles.photo_storage_keys END;

  RETURN jsonb_build_object(
    'old_ktp_storage_key', previous_ktp,
    'old_photo_storage_keys', coalesce(previous_photos, '{}'::uuid[])
  );
END;
$_$;


--
-- Name: submit_talent_application(uuid, text, text, text, text, text, text, text, text, date, smallint, smallint, text[], text, text, text[]); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.submit_talent_application(p_id uuid, p_full_name text, p_phone text, p_full_address text, p_province text, p_city text, p_district text, p_village text, p_postal_code text, p_date_of_birth date, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_ktp_storage_key text, p_ktp_mime text, p_photo_storage_keys text[]) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
DECLARE
  customer_id uuid := temenin_private.request_subject();
BEGIN
  IF customer_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM temenin_api.customers c WHERE c.id = customer_id AND c.active
    ) OR p_id IS NULL OR p_full_name IS NULL
    OR length(trim(p_full_name)) NOT BETWEEN 1 AND 120
    OR p_phone IS NULL OR p_phone !~ '^[+][1-9][0-9]{7,14}$'
    OR p_full_address IS NULL OR length(trim(p_full_address)) NOT BETWEEN 1 AND 500
    OR p_province IS NULL OR length(trim(p_province)) NOT BETWEEN 1 AND 100
    OR p_city IS NULL OR length(trim(p_city)) NOT BETWEEN 1 AND 100
    OR p_district IS NULL OR length(trim(p_district)) NOT BETWEEN 1 AND 100
    OR p_village IS NULL OR length(trim(p_village)) NOT BETWEEN 1 AND 100
    OR p_postal_code IS NULL OR p_postal_code !~ '^[0-9]{5}$'
    OR p_date_of_birth IS NULL
    OR extract(year FROM pg_catalog.age(current_date, p_date_of_birth)) NOT BETWEEN 18 AND 120
    OR p_height_cm IS NULL OR p_height_cm NOT BETWEEN 100 AND 250
    OR p_weight_kg IS NULL OR p_weight_kg NOT BETWEEN 25 AND 300
    OR p_hobbies IS NULL OR cardinality(p_hobbies) NOT BETWEEN 1 AND 12
    OR array_position(p_hobbies, NULL) IS NOT NULL
    OR EXISTS (SELECT 1 FROM unnest(p_hobbies) AS item(hobby) WHERE length(trim(item.hobby)) NOT BETWEEN 1 AND 80)
    OR p_ktp_storage_key IS NULL OR p_ktp_storage_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR p_ktp_mime IS NULL OR p_ktp_mime NOT IN ('image/jpeg', 'image/png', 'image/webp')
    OR p_photo_storage_keys IS NULL OR cardinality(p_photo_storage_keys) NOT BETWEEN 1 AND 3
    OR array_position(p_photo_storage_keys, NULL) IS NOT NULL
    OR array_to_string(p_photo_storage_keys, '|') !~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})([|][0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){0,2}$' THEN
    RAISE EXCEPTION 'invalid talent application' USING ERRCODE = '22023';
  END IF;

  INSERT INTO temenin_private.talent_applications (
    id, customer_id, full_name, phone, age, date_of_birth, height_cm, weight_kg, hobbies,
    full_address, province, city, district, village, postal_code,
    ktp_storage_key, ktp_mime, photo_storage_keys
  ) VALUES (
    p_id, customer_id, trim(p_full_name), p_phone,
    extract(year FROM pg_catalog.age(current_date, p_date_of_birth))::smallint,
    p_date_of_birth, p_height_cm, p_weight_kg, p_hobbies,
    trim(p_full_address), trim(p_province), trim(p_city), trim(p_district), trim(p_village), p_postal_code,
    lower(p_ktp_storage_key), p_ktp_mime, p_photo_storage_keys
  );
  RETURN p_id;
END;
$_$;


--
-- Name: update_own_talent_profile(text, text, integer, smallint, smallint, text[], text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.update_own_talent_profile(p_name text, p_city text, p_hourly_price integer, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_image_url text) RETURNS TABLE(name text, city text, hourly_price integer, height_cm smallint, weight_kg smallint, hobbies text[], image_url text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
    AS $_$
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
    OR (p_image_url IS NOT NULL AND p_image_url !~ '^/images/partners/uploads/[a-f0-9]{48}[.](jpg|webp)$')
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
      hobbies = p_hobbies,
      image_url = coalesce(p_image_url, t.image_url)
  WHERE t.id = v_partner_id
  RETURNING t.name, t.city, t.hourly_price, t.height_cm, t.weight_kg, t.hobbies, t.image_url;
END;
$_$;


--
-- Name: update_own_talent_schedule_gap(smallint); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.update_own_talent_schedule_gap(p_schedule_gap_hours smallint) RETURNS TABLE(schedule_gap_hours smallint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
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


--
-- Name: verify_customer_profile(uuid); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.verify_customer_profile(p_customer_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
BEGIN
  UPDATE temenin_private.customer_profiles p
  SET verified_at = now()
  FROM temenin_api.customers c
  WHERE p.customer_id = p_customer_id AND c.id = p.customer_id AND c.active
    AND length(trim(p.full_address)) BETWEEN 1 AND 500
    AND p.postal_code ~ '^[0-9]{5}$'
    AND length(trim(p.province)) BETWEEN 1 AND 100
    AND length(trim(p.city)) BETWEEN 1 AND 100
    AND length(trim(p.district)) BETWEEN 1 AND 100
    AND length(trim(p.village)) BETWEEN 1 AND 100
    AND p.ktp_storage_key IS NOT NULL AND p.ktp_mime IS NOT NULL
    AND cardinality(p.photo_storage_keys) = 3;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT409' USING MESSAGE = 'customer_profile_incomplete'; END IF;
  RETURN true;
END;
$_$;


--
-- Name: verify_otp(text, text, text); Type: FUNCTION; Schema: temenin_api; Owner: -
--

CREATE FUNCTION temenin_api.verify_otp(p_role text, p_email text, p_code_hash text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_api', 'temenin_private', 'pg_temp'
    AS $_$
DECLARE
  challenge temenin_private.otp_challenges%ROWTYPE;
  account_id uuid;
  account_name text;
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('customer', 'admin') OR p_email IS NULL
     OR p_code_hash IS NULL OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_role || ':' || lower(trim(p_email)), 0));
  SELECT * INTO challenge
  FROM temenin_private.otp_challenges
  WHERE role = p_role AND email = lower(trim(p_email)) AND consumed_at IS NULL
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;

  IF NOT FOUND OR challenge.expires_at <= now() OR challenge.attempts >= challenge.max_attempts THEN
    IF FOUND THEN
      UPDATE temenin_private.otp_challenges SET consumed_at = now() WHERE id = challenge.id;
    END IF;
    RETURN jsonb_build_object('ok', false);
  END IF;

  IF challenge.code_hash <> p_code_hash THEN
    UPDATE temenin_private.otp_challenges
    SET attempts = attempts + 1,
        consumed_at = CASE WHEN attempts + 1 >= max_attempts THEN now() ELSE NULL END
    WHERE id = challenge.id;
    RETURN jsonb_build_object('ok', false);
  END IF;

  UPDATE temenin_private.otp_challenges SET consumed_at = now() WHERE id = challenge.id;

  IF p_role = 'customer' THEN
    IF NOT EXISTS (SELECT 1 FROM temenin_api.customers WHERE email = challenge.email)
       AND challenge.name IS NULL THEN
      RETURN jsonb_build_object('ok', false);
    END IF;
    INSERT INTO temenin_api.customers (email, name)
    VALUES (challenge.email, coalesce(challenge.name, challenge.email))
    ON CONFLICT (email) DO NOTHING
    RETURNING id, name INTO account_id, account_name;
    IF account_id IS NULL THEN
      SELECT id, name INTO account_id, account_name
      FROM temenin_api.customers WHERE email = challenge.email AND active;
    END IF;
  ELSE
    SELECT id, name INTO account_id, account_name
    FROM temenin_api.admins WHERE email = challenge.email AND active;
  END IF;

  IF account_id IS NULL THEN
    RETURN jsonb_build_object('ok', false);
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', account_id, 'email', challenge.email,
                            'name', account_name, 'role', p_role);
END;
$_$;


--
-- Name: activate_approved_talent(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.activate_approved_talent() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE temenin_private.talents
    SET active = true, verified = true
    WHERE id = NEW.partner_id;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_verified_customer_ktp(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.guard_verified_customer_ktp() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  IF OLD.verified_at IS NOT NULL
    AND ROW(NEW.ktp_storage_key, NEW.ktp_mime)
      IS DISTINCT FROM ROW(OLD.ktp_storage_key, OLD.ktp_mime) THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE = 'customer_ktp_locked';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: is_talent_customer(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.is_talent_customer() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM temenin_private.partner_accounts pa
    WHERE pa.customer_id = temenin_private.request_subject()
  )
$$;


--
-- Name: record_completed_order_earning(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.record_completed_order_earning() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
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


--
-- Name: request_subject(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.request_subject() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;


--
-- Name: snapshot_order_earning(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.snapshot_order_earning() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'temenin_private', 'pg_temp'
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


--
-- Name: touch_customer_profile_updated_at(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.touch_customer_profile_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


--
-- Name: touch_customer_updated_at(); Type: FUNCTION; Schema: temenin_private; Owner: -
--

CREATE FUNCTION temenin_private.touch_customer_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_categories; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_categories WITH (security_barrier='true') AS
 SELECT id,
    name,
    color,
    foreground,
    display_order
   FROM temenin_private.categories;


--
-- Name: admin_customers; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_customers WITH (security_barrier='true') AS
 SELECT c.name,
    c.email,
    c.created_at,
    c.active,
    c.id,
    c.updated_at,
    c.deleted_at,
    p.full_address,
    p.postal_code,
    p.province,
    p.city,
    p.district,
    p.village,
    (p.ktp_storage_key IS NOT NULL) AS has_ktp,
    COALESCE(cardinality(p.photo_storage_keys), 0) AS photo_count,
    COALESCE(((p.customer_id IS NOT NULL) AND ((length(TRIM(BOTH FROM p.full_address)) >= 1) AND (length(TRIM(BOTH FROM p.full_address)) <= 500)) AND (p.postal_code ~ '^[0-9]{5}$'::text) AND ((length(TRIM(BOTH FROM p.province)) >= 1) AND (length(TRIM(BOTH FROM p.province)) <= 100)) AND ((length(TRIM(BOTH FROM p.city)) >= 1) AND (length(TRIM(BOTH FROM p.city)) <= 100)) AND ((length(TRIM(BOTH FROM p.district)) >= 1) AND (length(TRIM(BOTH FROM p.district)) <= 100)) AND ((length(TRIM(BOTH FROM p.village)) >= 1) AND (length(TRIM(BOTH FROM p.village)) <= 100)) AND (p.ktp_storage_key IS NOT NULL) AND (p.ktp_mime IS NOT NULL) AND (cardinality(p.photo_storage_keys) = 3)), false) AS profile_complete,
    COALESCE((p.verified_at IS NOT NULL), false) AS verified,
    p.verified_at
   FROM (temenin_api.customers c
     LEFT JOIN temenin_private.customer_profiles p ON ((p.customer_id = c.id)));


--
-- Name: admin_fee_settings; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_fee_settings WITH (security_barrier='true') AS
 SELECT id,
    app_fee_type,
    app_fee_value
   FROM temenin_private.fee_settings;


--
-- Name: admin_partner_categories; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_partner_categories WITH (security_barrier='true') AS
 SELECT pc.partner_id,
    pc.category_id,
    c.name AS category_name,
    c.color,
    c.foreground,
    c.display_order
   FROM (temenin_private.partner_categories pc
     JOIN temenin_private.categories c ON ((c.id = pc.category_id)));


--
-- Name: admin_partner_report_access; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_partner_report_access WITH (security_barrier='true') AS
 SELECT pa.partner_id,
    c.email,
    c.active
   FROM (temenin_private.partner_accounts pa
     JOIN temenin_api.customers c ON ((c.id = pa.customer_id)));


--
-- Name: admin_partners; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_partners WITH (security_barrier='true') AS
 SELECT id,
    name,
    image_url,
    gender,
    rating,
    review_count,
    review_count_label,
    hourly_price,
    city,
    distance_km,
    online,
    age,
    languages,
    completed_activities,
    biography,
    active,
    verified,
    height_cm,
    weight_kg,
    hobbies,
    gallery_urls
   FROM temenin_private.talents;


--
-- Name: admin_production_order_details; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_production_order_details WITH (security_barrier='true') AS
 SELECT o.id,
    o.service_request,
    o.service_date,
    o.start_time,
    o.duration_hours,
    o.meeting_place,
    o.note,
    o.status,
    o.created_at,
    c.name AS customer_name,
    p.name AS partner_name,
    o.start_requested_at,
    o.started_at
   FROM ((temenin_api.orders o
     JOIN temenin_api.customers c ON ((c.id = o.customer_id)))
     JOIN temenin_private.talents p ON ((p.id = o.partner_id)));


--
-- Name: admin_production_orders; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_production_orders WITH (security_barrier='true', security_invoker='true') AS
 SELECT id,
    status,
    customer_id,
    partner_id
   FROM temenin_api.orders;


--
-- Name: admin_talent_applications; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.admin_talent_applications WITH (security_barrier='true') AS
 SELECT a.id,
    a.customer_id,
    c.email,
    a.full_name,
    a.phone,
    a.age,
    a.height_cm,
    a.weight_kg,
    a.hobbies,
    a.ktp_storage_key,
    a.ktp_mime,
    a.photo_storage_keys,
    a.status,
    a.partner_id,
    a.submitted_at,
    a.approved_at,
    a.approval_email_sent_at,
    a.date_of_birth,
    a.full_address,
    a.province,
    a.city,
    a.district,
    a.village,
    a.postal_code
   FROM (temenin_private.talent_applications a
     JOIN temenin_api.customers c ON ((c.id = a.customer_id)));


--
-- Name: categories; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.categories WITH (security_barrier='true') AS
 SELECT id,
    name,
    color,
    foreground,
    display_order
   FROM temenin_private.categories;


--
-- Name: customer_orders; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.customer_orders WITH (security_barrier='true') AS
 SELECT o.id,
    o.service_request,
    o.service_date,
    o.start_time,
    o.duration_hours,
    o.meeting_place,
    o.note,
    o.status,
    o.created_at,
    p.name AS partner_name,
    o.start_requested_at,
    o.started_at
   FROM (temenin_api.orders o
     JOIN temenin_private.talents p ON ((p.id = o.partner_id)))
  WHERE (o.customer_id = temenin_private.request_subject());


--
-- Name: own_customer_profile; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.own_customer_profile WITH (security_barrier='true') AS
 SELECT c.name,
    p.full_address,
    p.postal_code,
    p.province,
    p.city,
    p.district,
    p.village,
    (p.ktp_storage_key IS NOT NULL) AS has_ktp,
    COALESCE(cardinality(p.photo_storage_keys), 0) AS photo_count,
    COALESCE(((p.customer_id IS NOT NULL) AND ((length(TRIM(BOTH FROM p.full_address)) >= 1) AND (length(TRIM(BOTH FROM p.full_address)) <= 500)) AND (p.postal_code ~ '^[0-9]{5}$'::text) AND ((length(TRIM(BOTH FROM p.province)) >= 1) AND (length(TRIM(BOTH FROM p.province)) <= 100)) AND ((length(TRIM(BOTH FROM p.city)) >= 1) AND (length(TRIM(BOTH FROM p.city)) <= 100)) AND ((length(TRIM(BOTH FROM p.district)) >= 1) AND (length(TRIM(BOTH FROM p.district)) <= 100)) AND ((length(TRIM(BOTH FROM p.village)) >= 1) AND (length(TRIM(BOTH FROM p.village)) <= 100)) AND (p.ktp_storage_key IS NOT NULL) AND (p.ktp_mime IS NOT NULL) AND (cardinality(p.photo_storage_keys) = 3)), false) AS profile_complete,
    COALESCE((p.verified_at IS NOT NULL), false) AS verified,
    p.verified_at
   FROM (temenin_api.customers c
     LEFT JOIN temenin_private.customer_profiles p ON ((p.customer_id = c.id)))
  WHERE ((c.id = temenin_private.request_subject()) AND c.active);


--
-- Name: own_talent_applications; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.own_talent_applications WITH (security_barrier='true') AS
 SELECT a.id,
    a.status,
    a.submitted_at,
    a.approved_at,
    a.partner_id,
    COALESCE((p.active AND p.verified), false) AS profile_ready
   FROM (temenin_private.talent_applications a
     LEFT JOIN temenin_private.talents p ON ((p.id = a.partner_id)))
  WHERE (a.customer_id = temenin_private.request_subject());


--
-- Name: own_talent_profile; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.own_talent_profile WITH (security_barrier='true') AS
 SELECT pa.partner_id,
    t.schedule_gap_hours,
    t.name,
    t.city,
    t.hourly_price,
    t.height_cm,
    t.weight_kg,
    t.hobbies,
    t.image_url
   FROM (temenin_private.partner_accounts pa
     JOIN temenin_private.talents t ON ((t.id = pa.partner_id)))
  WHERE (pa.customer_id = temenin_private.request_subject());


--
-- Name: public_talents; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.public_talents WITH (security_barrier='true') AS
 SELECT p.id,
    p.name,
    public_photos.urls[1] AS image_url,
    p.height_cm,
    p.weight_kg,
    p.hobbies,
    COALESCE(public_photos.urls, '{}'::text[]) AS gallery_urls,
    p.rating,
    p.review_count,
    p.review_count_label,
    p.hourly_price,
    p.city,
    COALESCE(array_agg(pc.category_id ORDER BY pc.category_id) FILTER (WHERE (pc.category_id IS NOT NULL)), '{}'::text[]) AS category_ids,
    p.uuid
   FROM ((temenin_private.talents p
     LEFT JOIN LATERAL ( SELECT COALESCE(( SELECT ARRAY[p.image_url] AS "array"
                  WHERE (p.image_url ~ '^/images/partners/uploads/[a-f0-9]{48}[.](jpg|webp)$'::text)), ( SELECT array_agg(format('/images/talents/%s/%s/%s.webp'::text, p.id, approved.id, photo.storage_key) ORDER BY photo."position") AS array_agg
                   FROM (( SELECT a.id,
                            a.photo_storage_keys
                           FROM temenin_private.talent_applications a
                          WHERE ((a.partner_id = p.id) AND (a.status = 'approved'::text))
                          ORDER BY a.approved_at DESC, a.submitted_at DESC
                         LIMIT 1) approved
                     CROSS JOIN LATERAL unnest(approved.photo_storage_keys) WITH ORDINALITY photo(storage_key, "position"))), ( SELECT array_agg(photo.url ORDER BY photo."position") AS array_agg
                   FROM unnest((ARRAY[p.image_url] || COALESCE(p.gallery_urls, '{}'::text[]))) WITH ORDINALITY photo(url, "position")
                  WHERE (photo.url ~ '^/images/partners/(partner-(0[1-9]|1[0-2])[.]jpg|uploads/[a-f0-9]{48}[.](jpg|webp))$'::text))) AS urls) public_photos ON (true))
     LEFT JOIN temenin_private.partner_categories pc ON ((pc.partner_id = p.id)))
  WHERE (p.active AND p.verified AND (NULLIF(btrim(p.city), ''::text) IS NOT NULL) AND (lower(btrim(p.city)) <> 'belum diisi'::text) AND (p.hourly_price >= 50000) AND (public_photos.urls[1] IS NOT NULL))
  GROUP BY p.id, p.name, public_photos.urls, p.height_cm, p.weight_kg, p.hobbies, p.rating, p.review_count, p.review_count_label, p.hourly_price, p.city, p.uuid;


--
-- Name: public_partners; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.public_partners WITH (security_barrier='true') AS
 SELECT id,
    name,
    image_url,
    rating,
    review_count,
    hourly_price,
    city,
    category_ids,
    review_count_label,
    uuid
   FROM temenin_api.public_talents;


--
-- Name: talent_orders; Type: VIEW; Schema: temenin_api; Owner: -
--

CREATE VIEW temenin_api.talent_orders WITH (security_barrier='true') AS
 SELECT o.id,
    o.service_request,
    o.service_date,
    o.start_time,
    o.duration_hours,
    o.meeting_place,
    o.note,
    o.status,
    o.created_at,
    c.name AS customer_name,
    o.start_requested_at,
    o.started_at
   FROM ((temenin_api.orders o
     JOIN temenin_private.partner_accounts pa ON ((pa.partner_id = o.partner_id)))
     JOIN temenin_api.customers c ON ((c.id = o.customer_id)))
  WHERE (pa.customer_id = temenin_private.request_subject());


--
-- Name: order_journal; Type: VIEW; Schema: temenin_private; Owner: -
--

CREATE VIEW temenin_private.order_journal AS
 SELECT t.id,
    line.account,
        CASE
            WHEN (t.reverses IS NULL) THEN line.debit
            ELSE line.credit
        END AS debit,
        CASE
            WHEN (t.reverses IS NULL) THEN line.credit
            ELSE line.debit
        END AS credit
   FROM (temenin_private.order_transactions t
     CROSS JOIN LATERAL ( VALUES ('Kas/Bank'::text,
                CASE
                    WHEN (((t.kind = 'payment'::text) AND t.cash_received) OR (t.kind = 'collection'::text)) THEN t.amount
                    ELSE 0
                END,
                CASE
                    WHEN ((t.kind = ANY (ARRAY['refund'::text, 'payout'::text])) AND t.cash_received) THEN t.amount
                    ELSE 0
                END), ('Piutang pesanan'::text,
                CASE
                    WHEN ((t.kind = 'earning'::text) OR ((t.kind = 'payment'::text) AND (NOT t.cash_received))) THEN t.amount
                    ELSE 0
                END,
                CASE
                    WHEN ((t.kind = 'collection'::text) OR ((t.kind = 'refund'::text) AND (NOT t.cash_received))) THEN t.amount
                    ELSE 0
                END), ('Pendapatan fee'::text,
                CASE
                    WHEN (t.kind = 'refund'::text) THEN t.app_fee
                    ELSE 0
                END,
                CASE
                    WHEN (t.kind = ANY (ARRAY['payment'::text, 'earning'::text])) THEN t.app_fee
                    ELSE 0
                END), ('Saldo mitra'::text,
                CASE
                    WHEN (t.kind = ANY (ARRAY['refund'::text, 'payout'::text])) THEN (t.amount - t.app_fee)
                    ELSE 0
                END,
                CASE
                    WHEN (t.kind = ANY (ARRAY['payment'::text, 'earning'::text])) THEN (t.amount - t.app_fee)
                    ELSE 0
                END)) line(account, debit, credit))
  WHERE ((line.debit <> 0) OR (line.credit <> 0));


--
-- Name: admins admin_reads_self; Type: POLICY; Schema: temenin_api; Owner: -
--

CREATE POLICY admin_reads_self ON temenin_api.admins FOR SELECT TO temenin_admin USING (((id = temenin_private.request_subject()) AND active));


--
-- Name: admins; Type: ROW SECURITY; Schema: temenin_api; Owner: -
--

ALTER TABLE temenin_api.admins ENABLE ROW LEVEL SECURITY;

--
-- Name: customers customer_reads_self; Type: POLICY; Schema: temenin_api; Owner: -
--

CREATE POLICY customer_reads_self ON temenin_api.customers FOR SELECT TO temenin_customer USING (((id = temenin_private.request_subject()) AND active));


--
-- Name: customers customer_updates_own_name; Type: POLICY; Schema: temenin_api; Owner: -
--

CREATE POLICY customer_updates_own_name ON temenin_api.customers FOR UPDATE TO temenin_customer USING (((id = temenin_private.request_subject()) AND active)) WITH CHECK (((id = temenin_private.request_subject()) AND active));


--
-- Name: customers; Type: ROW SECURITY; Schema: temenin_api; Owner: -
--

ALTER TABLE temenin_api.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: temenin_api; Owner: -
--

ALTER TABLE temenin_api.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: orders production_order_admin_read; Type: POLICY; Schema: temenin_api; Owner: -
--

CREATE POLICY production_order_admin_read ON temenin_api.orders FOR SELECT TO temenin_admin USING (true);


--
-- Name: orders production_order_admin_update; Type: POLICY; Schema: temenin_api; Owner: -
--

CREATE POLICY production_order_admin_update ON temenin_api.orders FOR UPDATE TO temenin_admin USING (true) WITH CHECK (true);


--
-- Name: orders production_order_customer_cancel; Type: POLICY; Schema: temenin_api; Owner: -
--

CREATE POLICY production_order_customer_cancel ON temenin_api.orders FOR UPDATE TO temenin_customer USING (((customer_id = temenin_private.request_subject()) AND (status = 'menunggu_admin'::text) AND (NOT temenin_private.is_talent_customer()))) WITH CHECK (((customer_id = temenin_private.request_subject()) AND (status = 'dibatalkan_customer'::text) AND (NOT temenin_private.is_talent_customer())));


--
-- Name: orders production_order_customer_read; Type: POLICY; Schema: temenin_api; Owner: -
--

CREATE POLICY production_order_customer_read ON temenin_api.orders FOR SELECT TO temenin_customer USING ((customer_id = temenin_private.request_subject()));


--
-- Name: customers customer_updated_at; Type: TRIGGER; Schema: temenin_api; Owner: -
--

CREATE TRIGGER customer_updated_at BEFORE UPDATE ON temenin_api.customers FOR EACH ROW EXECUTE FUNCTION temenin_private.touch_customer_updated_at();


--
-- Name: orders production_order_completed_earning; Type: TRIGGER; Schema: temenin_api; Owner: -
--

CREATE TRIGGER production_order_completed_earning AFTER UPDATE OF status ON temenin_api.orders FOR EACH ROW EXECUTE FUNCTION temenin_private.record_completed_order_earning();


--
-- Name: orders production_order_earning_snapshot; Type: TRIGGER; Schema: temenin_api; Owner: -
--

CREATE TRIGGER production_order_earning_snapshot BEFORE INSERT OR UPDATE ON temenin_api.orders FOR EACH ROW EXECUTE FUNCTION temenin_private.snapshot_order_earning();


--
-- Name: orders production_orders_guard_update; Type: TRIGGER; Schema: temenin_api; Owner: -
--

CREATE TRIGGER production_orders_guard_update BEFORE INSERT OR UPDATE ON temenin_api.orders FOR EACH ROW EXECUTE FUNCTION temenin_api.guard_production_order_update();


--
-- Name: customer_profiles customer_profile_updated_at; Type: TRIGGER; Schema: temenin_private; Owner: -
--

CREATE TRIGGER customer_profile_updated_at BEFORE UPDATE ON temenin_private.customer_profiles FOR EACH ROW EXECUTE FUNCTION temenin_private.touch_customer_profile_updated_at();


--
-- Name: customer_profiles customer_profile_verified_ktp_guard; Type: TRIGGER; Schema: temenin_private; Owner: -
--

CREATE TRIGGER customer_profile_verified_ktp_guard BEFORE UPDATE ON temenin_private.customer_profiles FOR EACH ROW EXECUTE FUNCTION temenin_private.guard_verified_customer_ktp();


--
-- Name: talent_applications talent_application_approval_activates_profile; Type: TRIGGER; Schema: temenin_private; Owner: -
--

CREATE TRIGGER talent_application_approval_activates_profile AFTER UPDATE OF status ON temenin_private.talent_applications FOR EACH ROW EXECUTE FUNCTION temenin_private.activate_approved_talent();


--
-- Name: COLUMN talent_applications.age; Type: COMMENT; Schema: temenin_private; Owner: -
--

COMMENT ON COLUMN temenin_private.talent_applications.age IS 'Age snapshot retained for legacy application records and profile creation; new values are derived from date_of_birth.';


--
-- Name: COLUMN talent_applications.date_of_birth; Type: COMMENT; Schema: temenin_private; Owner: -
--

COMMENT ON COLUMN temenin_private.talent_applications.date_of_birth IS 'Private birth date supplied on new applications; legacy applications remain NULL rather than receiving an inferred date.';


--
-- Name: COLUMN talent_applications.full_address; Type: COMMENT; Schema: temenin_private; Owner: -
--

COMMENT ON COLUMN temenin_private.talent_applications.full_address IS 'Private street-level address provided by the talent applicant.';


--
-- Name: COLUMN talent_applications.postal_code; Type: COMMENT; Schema: temenin_private; Owner: -
--

COMMENT ON COLUMN temenin_private.talent_applications.postal_code IS 'Five-digit postal code used to look up the private administrative area fields.';


--
-- Name: SCHEMA temenin_api; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA temenin_api TO temenin_anon;
GRANT USAGE ON SCHEMA temenin_api TO temenin_auth;
GRANT USAGE ON SCHEMA temenin_api TO temenin_customer;
GRANT USAGE ON SCHEMA temenin_api TO temenin_admin;
GRANT USAGE ON SCHEMA temenin_api TO temenin_authenticator;


--
-- Name: SCHEMA temenin_private; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA temenin_private TO temenin_customer;
GRANT USAGE ON SCHEMA temenin_private TO temenin_admin;


--
-- Name: FUNCTION admin_customer_profile_files(p_customer_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.admin_customer_profile_files(p_customer_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.admin_customer_profile_files(p_customer_id uuid) TO temenin_admin;


--
-- Name: FUNCTION admin_update_customer(p_customer_id uuid, p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.admin_update_customer(p_customer_id uuid, p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.admin_update_customer(p_customer_id uuid, p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]) TO temenin_admin;


--
-- Name: FUNCTION approve_talent_application(p_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.approve_talent_application(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.approve_talent_application(p_id uuid) TO temenin_admin;


--
-- Name: FUNCTION cancel_otp(p_challenge_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.cancel_otp(p_challenge_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.cancel_otp(p_challenge_id uuid) TO temenin_auth;


--
-- Name: FUNCTION clear_admin_login_attempts(p_email text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.clear_admin_login_attempts(p_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.clear_admin_login_attempts(p_email text) TO temenin_auth;


--
-- Name: FUNCTION clear_talent_application_ktp(p_id uuid, p_storage_key text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.clear_talent_application_ktp(p_id uuid, p_storage_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.clear_talent_application_ktp(p_id uuid, p_storage_key text) TO temenin_admin;


--
-- Name: FUNCTION create_customer_order(p_partner_id integer, p_service_request text, p_service_date date, p_start_time time without time zone, p_duration_hours smallint, p_meeting_place text, p_note text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.create_customer_order(p_partner_id integer, p_service_request text, p_service_date date, p_start_time time without time zone, p_duration_hours smallint, p_meeting_place text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.create_customer_order(p_partner_id integer, p_service_request text, p_service_date date, p_start_time time without time zone, p_duration_hours smallint, p_meeting_place text, p_note text) TO temenin_customer;


--
-- Name: FUNCTION create_session(p_role text, p_user_id uuid, p_token_hash text, p_ttl_seconds integer); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.create_session(p_role text, p_user_id uuid, p_token_hash text, p_ttl_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.create_session(p_role text, p_user_id uuid, p_token_hash text, p_ttl_seconds integer) TO temenin_auth;


--
-- Name: FUNCTION guard_production_order_update(); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.guard_production_order_update() FROM PUBLIC;


--
-- Name: FUNCTION link_partner_account(p_partner_id integer, p_email text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.link_partner_account(p_partner_id integer, p_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.link_partner_account(p_partner_id integer, p_email text) TO temenin_admin;


--
-- Name: FUNCTION lookup_admin_password(p_email text, p_source text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.lookup_admin_password(p_email text, p_source text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.lookup_admin_password(p_email text, p_source text) TO temenin_auth;


--
-- Name: FUNCTION lookup_session(p_role text, p_token_hash text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.lookup_session(p_role text, p_token_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.lookup_session(p_role text, p_token_hash text) TO temenin_auth;


--
-- Name: FUNCTION mark_talent_application_email_sent(p_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.mark_talent_application_email_sent(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.mark_talent_application_email_sent(p_id uuid) TO temenin_admin;


--
-- Name: FUNCTION order_accounting_report(p_before bigint, p_partner_id integer); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.order_accounting_report(p_before bigint, p_partner_id integer) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.order_accounting_report(p_before bigint, p_partner_id integer) TO temenin_admin;
GRANT ALL ON FUNCTION temenin_api.order_accounting_report(p_before bigint, p_partner_id integer) TO temenin_customer;


--
-- Name: FUNCTION own_customer_profile_photo_keys(); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.own_customer_profile_photo_keys() FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.own_customer_profile_photo_keys() TO temenin_customer;


--
-- Name: FUNCTION record_order_transaction(p_kind text, p_order_ref text, p_partner_id integer, p_amount integer, p_evidence text, p_date date, p_reverses bigint); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.record_order_transaction(p_kind text, p_order_ref text, p_partner_id integer, p_amount integer, p_evidence text, p_date date, p_reverses bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.record_order_transaction(p_kind text, p_order_ref text, p_partner_id integer, p_amount integer, p_evidence text, p_date date, p_reverses bigint) TO temenin_admin;


--
-- Name: FUNCTION reject_talent_application(p_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.reject_talent_application(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.reject_talent_application(p_id uuid) TO temenin_admin;


--
-- Name: FUNCTION request_order_start(p_order_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.request_order_start(p_order_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.request_order_start(p_order_id uuid) TO temenin_customer;


--
-- Name: FUNCTION request_otp(p_role text, p_email text, p_name text, p_code_hash text, p_ttl_seconds integer, p_resend_seconds integer, p_max_attempts integer, p_max_per_hour integer); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.request_otp(p_role text, p_email text, p_name text, p_code_hash text, p_ttl_seconds integer, p_resend_seconds integer, p_max_attempts integer, p_max_per_hour integer) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.request_otp(p_role text, p_email text, p_name text, p_code_hash text, p_ttl_seconds integer, p_resend_seconds integer, p_max_attempts integer, p_max_per_hour integer) TO temenin_auth;


--
-- Name: FUNCTION respond_order_start(p_order_id uuid, p_confirmed boolean); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.respond_order_start(p_order_id uuid, p_confirmed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.respond_order_start(p_order_id uuid, p_confirmed boolean) TO temenin_customer;


--
-- Name: FUNCTION restore_customer(p_customer_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.restore_customer(p_customer_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.restore_customer(p_customer_id uuid) TO temenin_admin;


--
-- Name: FUNCTION revoke_session(p_role text, p_token_hash text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.revoke_session(p_role text, p_token_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.revoke_session(p_role text, p_token_hash text) TO temenin_auth;


--
-- Name: FUNCTION set_partner_categories(p_partner_id integer, p_category_ids text[]); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.set_partner_categories(p_partner_id integer, p_category_ids text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.set_partner_categories(p_partner_id integer, p_category_ids text[]) TO temenin_admin;


--
-- Name: FUNCTION soft_delete_customer(p_customer_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.soft_delete_customer(p_customer_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.soft_delete_customer(p_customer_id uuid) TO temenin_admin;


--
-- Name: FUNCTION submit_customer_profile(p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.submit_customer_profile(p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.submit_customer_profile(p_name text, p_full_address text, p_postal_code text, p_province text, p_city text, p_district text, p_village text, p_replace_ktp boolean, p_ktp_storage_key uuid, p_ktp_mime text, p_replace_photos boolean, p_photo_storage_keys uuid[]) TO temenin_customer;


--
-- Name: FUNCTION submit_talent_application(p_id uuid, p_full_name text, p_phone text, p_full_address text, p_province text, p_city text, p_district text, p_village text, p_postal_code text, p_date_of_birth date, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_ktp_storage_key text, p_ktp_mime text, p_photo_storage_keys text[]); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.submit_talent_application(p_id uuid, p_full_name text, p_phone text, p_full_address text, p_province text, p_city text, p_district text, p_village text, p_postal_code text, p_date_of_birth date, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_ktp_storage_key text, p_ktp_mime text, p_photo_storage_keys text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.submit_talent_application(p_id uuid, p_full_name text, p_phone text, p_full_address text, p_province text, p_city text, p_district text, p_village text, p_postal_code text, p_date_of_birth date, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_ktp_storage_key text, p_ktp_mime text, p_photo_storage_keys text[]) TO temenin_customer;


--
-- Name: FUNCTION update_own_talent_profile(p_name text, p_city text, p_hourly_price integer, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_image_url text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.update_own_talent_profile(p_name text, p_city text, p_hourly_price integer, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_image_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.update_own_talent_profile(p_name text, p_city text, p_hourly_price integer, p_height_cm smallint, p_weight_kg smallint, p_hobbies text[], p_image_url text) TO temenin_customer;


--
-- Name: FUNCTION update_own_talent_schedule_gap(p_schedule_gap_hours smallint); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.update_own_talent_schedule_gap(p_schedule_gap_hours smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.update_own_talent_schedule_gap(p_schedule_gap_hours smallint) TO temenin_customer;


--
-- Name: FUNCTION verify_customer_profile(p_customer_id uuid); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.verify_customer_profile(p_customer_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.verify_customer_profile(p_customer_id uuid) TO temenin_admin;


--
-- Name: FUNCTION verify_otp(p_role text, p_email text, p_code_hash text); Type: ACL; Schema: temenin_api; Owner: -
--

REVOKE ALL ON FUNCTION temenin_api.verify_otp(p_role text, p_email text, p_code_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_api.verify_otp(p_role text, p_email text, p_code_hash text) TO temenin_auth;


--
-- Name: FUNCTION activate_approved_talent(); Type: ACL; Schema: temenin_private; Owner: -
--

REVOKE ALL ON FUNCTION temenin_private.activate_approved_talent() FROM PUBLIC;


--
-- Name: FUNCTION guard_verified_customer_ktp(); Type: ACL; Schema: temenin_private; Owner: -
--

REVOKE ALL ON FUNCTION temenin_private.guard_verified_customer_ktp() FROM PUBLIC;


--
-- Name: FUNCTION is_talent_customer(); Type: ACL; Schema: temenin_private; Owner: -
--

REVOKE ALL ON FUNCTION temenin_private.is_talent_customer() FROM PUBLIC;
GRANT ALL ON FUNCTION temenin_private.is_talent_customer() TO temenin_customer;


--
-- Name: FUNCTION record_completed_order_earning(); Type: ACL; Schema: temenin_private; Owner: -
--

REVOKE ALL ON FUNCTION temenin_private.record_completed_order_earning() FROM PUBLIC;


--
-- Name: FUNCTION request_subject(); Type: ACL; Schema: temenin_private; Owner: -
--

GRANT ALL ON FUNCTION temenin_private.request_subject() TO temenin_customer;
GRANT ALL ON FUNCTION temenin_private.request_subject() TO temenin_admin;


--
-- Name: FUNCTION snapshot_order_earning(); Type: ACL; Schema: temenin_private; Owner: -
--

REVOKE ALL ON FUNCTION temenin_private.snapshot_order_earning() FROM PUBLIC;


--
-- Name: FUNCTION touch_customer_profile_updated_at(); Type: ACL; Schema: temenin_private; Owner: -
--

REVOKE ALL ON FUNCTION temenin_private.touch_customer_profile_updated_at() FROM PUBLIC;


--
-- Name: FUNCTION touch_customer_updated_at(); Type: ACL; Schema: temenin_private; Owner: -
--

REVOKE ALL ON FUNCTION temenin_private.touch_customer_updated_at() FROM PUBLIC;


--
-- Name: TABLE admin_categories; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT,DELETE ON TABLE temenin_api.admin_categories TO temenin_admin;


--
-- Name: COLUMN admin_categories.id; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(id) ON TABLE temenin_api.admin_categories TO temenin_admin;


--
-- Name: COLUMN admin_categories.name; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(name),UPDATE(name) ON TABLE temenin_api.admin_categories TO temenin_admin;


--
-- Name: COLUMN admin_categories.color; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(color),UPDATE(color) ON TABLE temenin_api.admin_categories TO temenin_admin;


--
-- Name: COLUMN admin_categories.foreground; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(foreground),UPDATE(foreground) ON TABLE temenin_api.admin_categories TO temenin_admin;


--
-- Name: COLUMN admin_categories.display_order; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(display_order),UPDATE(display_order) ON TABLE temenin_api.admin_categories TO temenin_admin;


--
-- Name: TABLE customers; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.customers TO temenin_customer;


--
-- Name: COLUMN customers.name; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT UPDATE(name) ON TABLE temenin_api.customers TO temenin_customer;


--
-- Name: TABLE admin_customers; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admin_customers TO temenin_admin;


--
-- Name: TABLE admin_fee_settings; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admin_fee_settings TO temenin_admin;


--
-- Name: COLUMN admin_fee_settings.app_fee_type; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT UPDATE(app_fee_type) ON TABLE temenin_api.admin_fee_settings TO temenin_admin;


--
-- Name: COLUMN admin_fee_settings.app_fee_value; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT UPDATE(app_fee_value) ON TABLE temenin_api.admin_fee_settings TO temenin_admin;


--
-- Name: TABLE admin_partner_categories; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admin_partner_categories TO temenin_admin;


--
-- Name: TABLE admin_partner_report_access; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admin_partner_report_access TO temenin_admin;


--
-- Name: TABLE admin_partners; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT,DELETE ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.name; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(name),UPDATE(name) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.image_url; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(image_url),UPDATE(image_url) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.gender; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(gender),UPDATE(gender) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.rating; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(rating),UPDATE(rating) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.review_count; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(review_count),UPDATE(review_count) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.review_count_label; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(review_count_label),UPDATE(review_count_label) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.hourly_price; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(hourly_price),UPDATE(hourly_price) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.city; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(city),UPDATE(city) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.distance_km; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(distance_km),UPDATE(distance_km) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.online; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(online),UPDATE(online) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.age; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(age),UPDATE(age) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.languages; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(languages),UPDATE(languages) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.completed_activities; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(completed_activities),UPDATE(completed_activities) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.biography; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(biography),UPDATE(biography) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.active; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(active),UPDATE(active) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.verified; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(verified),UPDATE(verified) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.height_cm; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(height_cm),UPDATE(height_cm) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.weight_kg; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(weight_kg),UPDATE(weight_kg) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.hobbies; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(hobbies),UPDATE(hobbies) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: COLUMN admin_partners.gallery_urls; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT INSERT(gallery_urls),UPDATE(gallery_urls) ON TABLE temenin_api.admin_partners TO temenin_admin;


--
-- Name: TABLE orders; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.orders TO temenin_admin;
GRANT SELECT ON TABLE temenin_api.orders TO temenin_customer;


--
-- Name: COLUMN orders.status; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT UPDATE(status) ON TABLE temenin_api.orders TO temenin_admin;
GRANT UPDATE(status) ON TABLE temenin_api.orders TO temenin_customer;


--
-- Name: TABLE admin_production_order_details; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admin_production_order_details TO temenin_admin;


--
-- Name: TABLE admin_production_orders; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admin_production_orders TO temenin_admin;


--
-- Name: COLUMN admin_production_orders.status; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT UPDATE(status) ON TABLE temenin_api.admin_production_orders TO temenin_admin;


--
-- Name: TABLE admin_talent_applications; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admin_talent_applications TO temenin_admin;


--
-- Name: TABLE admins; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.admins TO temenin_admin;


--
-- Name: TABLE categories; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.categories TO temenin_anon;
GRANT SELECT ON TABLE temenin_api.categories TO temenin_auth;
GRANT SELECT ON TABLE temenin_api.categories TO temenin_customer;
GRANT SELECT ON TABLE temenin_api.categories TO temenin_admin;


--
-- Name: TABLE customer_orders; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.customer_orders TO temenin_customer;


--
-- Name: TABLE own_customer_profile; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.own_customer_profile TO temenin_customer;


--
-- Name: TABLE own_talent_applications; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.own_talent_applications TO temenin_customer;


--
-- Name: TABLE own_talent_profile; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.own_talent_profile TO temenin_customer;


--
-- Name: TABLE public_talents; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.public_talents TO temenin_anon;
GRANT SELECT ON TABLE temenin_api.public_talents TO temenin_auth;
GRANT SELECT ON TABLE temenin_api.public_talents TO temenin_customer;


--
-- Name: TABLE public_partners; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.public_partners TO temenin_anon;
GRANT SELECT ON TABLE temenin_api.public_partners TO temenin_auth;
GRANT SELECT ON TABLE temenin_api.public_partners TO temenin_customer;
GRANT SELECT ON TABLE temenin_api.public_partners TO temenin_admin;


--
-- Name: TABLE talent_orders; Type: ACL; Schema: temenin_api; Owner: -
--

GRANT SELECT ON TABLE temenin_api.talent_orders TO temenin_customer;


--
-- PostgreSQL database dump complete
--



-- The singleton defaults are configuration, not migrated user data.
INSERT INTO temenin_private.fee_settings (id) VALUES (1);

RESET ROLE;
NOTIFY pgrst, 'reload schema';
