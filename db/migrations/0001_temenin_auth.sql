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
CREATE SCHEMA temenin_api AUTHORIZATION temenin_owner;
CREATE SCHEMA temenin_private AUTHORIZATION temenin_owner;
SET LOCAL ROLE temenin_owner;

CREATE TABLE temenin_api.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE temenin_api.admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  active boolean NOT NULL DEFAULT true,
  password_hash text CHECK (password_hash IS NULL OR password_hash LIKE '$scrypt$16384$8$1$%'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE temenin_private.otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role text NOT NULL CHECK (role IN ('customer', 'admin')),
  email text NOT NULL,
  name text,
  code_hash text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL CHECK (max_attempts BETWEEN 1 AND 20),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz
);

CREATE INDEX otp_challenges_email_created_idx
  ON temenin_private.otp_challenges (role, email, created_at DESC);

CREATE TABLE temenin_private.sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  role text NOT NULL CHECK (role IN ('customer', 'admin')),
  customer_id uuid REFERENCES temenin_api.customers(id) ON DELETE CASCADE,
  admin_id uuid REFERENCES temenin_api.admins(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK (
    (role = 'customer' AND customer_id IS NOT NULL AND admin_id IS NULL)
    OR (role = 'admin' AND admin_id IS NOT NULL AND customer_id IS NULL)
  )
);

CREATE FUNCTION temenin_private.request_subject() RETURNS uuid
LANGUAGE sql STABLE
AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

ALTER TABLE temenin_api.customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_reads_self ON temenin_api.customers
  FOR SELECT TO temenin_customer
  USING (id = temenin_private.request_subject() AND active);

ALTER TABLE temenin_api.admins ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_reads_self ON temenin_api.admins
  FOR SELECT TO temenin_admin
  USING (id = temenin_private.request_subject() AND active);

CREATE FUNCTION temenin_api.request_otp(
  p_role text,
  p_email text,
  p_name text,
  p_code_hash text,
  p_ttl_seconds integer,
  p_resend_seconds integer,
  p_max_attempts integer,
  p_max_per_hour integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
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
$$;

CREATE FUNCTION temenin_api.cancel_otp(p_challenge_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
  UPDATE temenin_private.otp_challenges SET consumed_at = now()
  WHERE id = p_challenge_id AND consumed_at IS NULL
$$;

CREATE FUNCTION temenin_api.verify_otp(p_role text, p_email text, p_code_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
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
$$;

CREATE FUNCTION temenin_api.create_session(
  p_role text, p_user_id uuid, p_token_hash text, p_ttl_seconds integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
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
$$;

CREATE FUNCTION temenin_api.lookup_session(p_role text, p_token_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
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

CREATE FUNCTION temenin_api.revoke_session(p_role text, p_token_hash text) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
  UPDATE temenin_private.sessions SET revoked_at = now()
  WHERE role = p_role AND token_hash = p_token_hash AND revoked_at IS NULL
$$;

CREATE TABLE temenin_private.admin_login_attempts (
  email text PRIMARY KEY CHECK (email = lower(email) AND length(email) <= 254),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  locked_until timestamptz
);

CREATE FUNCTION temenin_api.lookup_admin_password(p_email text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, temenin_api, temenin_private, pg_temp
AS $$
DECLARE
  normalized_email text := lower(trim(p_email));
  window_started timestamptz;
  attempt_count smallint;
  locked_until timestamptz;
  admin_account jsonb;
BEGIN
  IF normalized_email IS NULL OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' OR length(normalized_email) > 254 THEN
    RAISE EXCEPTION 'invalid admin login' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('admin-password:' || normalized_email, 0));
  INSERT INTO temenin_private.admin_login_attempts (email) VALUES (normalized_email) ON CONFLICT DO NOTHING;
  SELECT window_started_at, attempts, admin_login_attempts.locked_until
    INTO window_started, attempt_count, locked_until
    FROM temenin_private.admin_login_attempts WHERE email = normalized_email FOR UPDATE;
  IF window_started < now() - interval '15 minutes' THEN
    UPDATE temenin_private.admin_login_attempts SET window_started_at = now(), attempts = 0, locked_until = NULL WHERE email = normalized_email;
    attempt_count := 0;
    locked_until := NULL;
  END IF;
  IF locked_until > now() THEN RETURN jsonb_build_object('allowed', false); END IF;
  IF attempt_count >= 5 THEN
    UPDATE temenin_private.admin_login_attempts SET locked_until = now() + interval '15 minutes' WHERE email = normalized_email;
    RETURN jsonb_build_object('allowed', false);
  END IF;
  UPDATE temenin_private.admin_login_attempts SET attempts = attempts + 1 WHERE email = normalized_email;
  SELECT jsonb_build_object('id', id, 'email', email, 'name', name, 'password_hash', password_hash)
    INTO admin_account FROM temenin_api.admins WHERE email = normalized_email AND active;
  RETURN jsonb_build_object('allowed', true, 'admin', admin_account);
END
$$;

CREATE FUNCTION temenin_api.clear_admin_login_attempts(p_email text) RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, temenin_private, pg_temp
AS $$
  DELETE FROM temenin_private.admin_login_attempts WHERE email = lower(trim(p_email))
$$;

CREATE TABLE temenin_private.fee_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  app_fee_type text NOT NULL DEFAULT 'percent',
  app_fee_value numeric NOT NULL DEFAULT 0,
  CHECK (
    (app_fee_type = 'percent' AND app_fee_value BETWEEN 0 AND 100 AND app_fee_value = round(app_fee_value, 2))
    OR (app_fee_type = 'fixed' AND app_fee_value BETWEEN 0 AND 2147483647 AND app_fee_value = trunc(app_fee_value))
  ));

INSERT INTO temenin_private.fee_settings (id) VALUES (1);

CREATE VIEW temenin_api.admin_fee_settings WITH (security_barrier = true) AS
SELECT id, app_fee_type, app_fee_value
FROM temenin_private.fee_settings;

REVOKE ALL ON temenin_private.fee_settings, temenin_api.admin_fee_settings
  FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.admin_fee_settings TO temenin_admin;
GRANT UPDATE (app_fee_type, app_fee_value)
  ON temenin_api.admin_fee_settings TO temenin_admin;

REVOKE ALL ON TABLE temenin_private.admin_login_attempts FROM PUBLIC, temenin_anon, temenin_auth, temenin_customer, temenin_admin;
REVOKE ALL ON FUNCTION temenin_api.lookup_admin_password(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION temenin_api.clear_admin_login_attempts(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION temenin_api.lookup_admin_password(text) TO temenin_auth;
GRANT EXECUTE ON FUNCTION temenin_api.clear_admin_login_attempts(text) TO temenin_auth;

RESET ROLE;

REVOKE ALL ON SCHEMA temenin_private FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA temenin_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA temenin_api FROM PUBLIC;
GRANT USAGE ON SCHEMA temenin_api TO temenin_anon, temenin_auth, temenin_customer, temenin_admin;
GRANT USAGE ON SCHEMA temenin_private TO temenin_customer, temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_private.request_subject() TO temenin_customer, temenin_admin;
GRANT SELECT ON temenin_api.customers TO temenin_customer;
GRANT SELECT ON temenin_api.admins TO temenin_admin;
GRANT EXECUTE ON FUNCTION temenin_api.request_otp(text,text,text,text,integer,integer,integer,integer) TO temenin_auth;
GRANT EXECUTE ON FUNCTION temenin_api.cancel_otp(uuid) TO temenin_auth;
GRANT EXECUTE ON FUNCTION temenin_api.verify_otp(text,text,text) TO temenin_auth;
GRANT EXECUTE ON FUNCTION temenin_api.create_session(text,uuid,text,integer) TO temenin_auth;
GRANT EXECUTE ON FUNCTION temenin_api.lookup_session(text,text) TO temenin_auth;
GRANT EXECUTE ON FUNCTION temenin_api.revoke_session(text,text) TO temenin_auth;
GRANT USAGE ON SCHEMA temenin_api TO temenin_authenticator;
