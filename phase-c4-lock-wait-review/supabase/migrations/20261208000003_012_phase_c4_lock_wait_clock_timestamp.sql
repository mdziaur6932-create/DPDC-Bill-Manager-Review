-- Migration 012: Phase C4 Lock-Wait Timestamp Remediation (clock_timestamp() after lock acquisition)
-- Target: Supabase PostgreSQL 15+
-- Forward-only migration preserving 001..011 untouched.

-- ============================================================================
-- 1. Fix reserve_tenant_login_attempt(): capture clock_timestamp() AFTER advisory locks
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reserve_tenant_login_attempt(
  p_login_key TEXT,
  p_ip_address TEXT DEFAULT NULL,
  p_window_minutes INTEGER DEFAULT 15,
  p_max_login_attempts INTEGER DEFAULT 5,
  p_max_ip_attempts INTEGER DEFAULT 20,
  p_reservation_ttl_seconds INTEGER DEFAULT 120
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ;
  v_window_start TIMESTAMPTZ;
  v_pending_cutoff TIMESTAMPTZ;
  v_expires_at TIMESTAMPTZ;
  v_ttl_seconds INTEGER := GREATEST(10, COALESCE(p_reservation_ttl_seconds, 120));
  v_login TEXT := lower(trim(COALESCE(p_login_key, '')));
  v_ip TEXT := NULLIF(trim(COALESCE(p_ip_address, '')), '');
  v_login_count INTEGER;
  v_ip_count INTEGER;
  v_attempt_id UUID;
BEGIN
  -- Acquire advisory locks BEFORE capturing timestamps
  PERFORM pg_advisory_xact_lock(hashtext('login:' || v_login));
  IF v_ip IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('ip:' || v_ip));
  END IF;

  -- Fresh wall-clock timestamp after all advisory locks are held
  v_now := clock_timestamp();
  v_window_start := v_now - make_interval(mins => GREATEST(1, p_window_minutes));
  v_pending_cutoff := v_now - make_interval(secs => v_ttl_seconds);
  v_expires_at := v_now + make_interval(secs => v_ttl_seconds);

  SELECT COUNT(*) INTO v_login_count
  FROM public.tenant_login_attempts
  WHERE login_key = v_login
    AND (
      (status = 'failed' AND attempted_at >= v_window_start)
      OR (
        status = 'pending'
        AND COALESCE(expires_at, attempted_at + make_interval(secs => v_ttl_seconds)) >= v_now
        AND attempted_at >= v_pending_cutoff
      )
    );

  IF v_login_count >= p_max_login_attempts THEN
    RETURN NULL;
  END IF;

  IF v_ip IS NOT NULL THEN
    SELECT COUNT(*) INTO v_ip_count
    FROM public.tenant_login_attempts
    WHERE ip_address = v_ip
      AND (
        (status = 'failed' AND attempted_at >= v_window_start)
        OR (
          status = 'pending'
          AND COALESCE(expires_at, attempted_at + make_interval(secs => v_ttl_seconds)) >= v_now
          AND attempted_at >= v_pending_cutoff
        )
      );

    IF v_ip_count >= p_max_ip_attempts THEN
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO public.tenant_login_attempts (login_key, ip_address, attempted_at, expires_at, succeeded, status)
  VALUES (v_login, COALESCE(v_ip, ''), v_now, v_expires_at, FALSE, 'pending')
  RETURNING id INTO v_attempt_id;

  RETURN v_attempt_id;
END;
$$;

-- ============================================================================
-- 2. Fix finalize_tenant_login_attempt(): capture clock_timestamp() AFTER FOR UPDATE lock
-- ============================================================================

CREATE OR REPLACE FUNCTION public.finalize_tenant_login_attempt(
  p_attempt_id UUID,
  p_succeeded BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ;
  v_row public.tenant_login_attempts%ROWTYPE;
BEGIN
  IF p_attempt_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_row
  FROM public.tenant_login_attempts
  WHERE id = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.status <> 'pending' THEN
    RETURN FALSE;
  END IF;

  -- Fresh wall-clock timestamp AFTER row lock is acquired
  v_now := clock_timestamp();

  -- Reject expired pending reservations (using stored expires_at or 120s default fallback)
  IF COALESCE(v_row.expires_at, v_row.attempted_at + INTERVAL '120 seconds') < v_now THEN
    RETURN FALSE;
  END IF;

  UPDATE public.tenant_login_attempts
  SET status = CASE WHEN p_succeeded THEN 'succeeded' ELSE 'failed' END,
      succeeded = p_succeeded,
      finalized_at = v_now
  WHERE id = p_attempt_id;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_tenant_login_attempt(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_tenant_login_attempt(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER)
  TO service_role;

REVOKE ALL ON FUNCTION public.finalize_tenant_login_attempt(UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_tenant_login_attempt(UUID, BOOLEAN)
  TO service_role;

-- ============================================================================
-- 3. Fix accept_tenant_invitation(): check expiry with clock_timestamp() AFTER FOR UPDATE lock
-- ============================================================================

CREATE OR REPLACE FUNCTION public.accept_tenant_invitation(p_raw_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_confirmed_email TEXT;
  v_email_confirmed_at TIMESTAMPTZ;
  v_hash TEXT;
  v_now TIMESTAMPTZ;
  v_inv public.tenant_invitations%ROWTYPE;
  v_membership_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authenticated session with confirmed email is required.';
  END IF;

  SELECT lower(COALESCE(email, '')), email_confirmed_at
  INTO v_confirmed_email, v_email_confirmed_at
  FROM auth.users
  WHERE id = v_uid;

  IF NOT FOUND OR v_email_confirmed_at IS NULL OR v_confirmed_email = '' THEN
    RAISE EXCEPTION 'Authenticated session with confirmed email is required.';
  END IF;

  IF p_raw_token IS NULL OR length(trim(p_raw_token)) < 16 THEN
    RAISE EXCEPTION 'Invalid invitation token.';
  END IF;

  v_hash := encode(digest(trim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_inv
  FROM public.tenant_invitations
  WHERE token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found or invalid token.';
  END IF;

  -- Fresh wall-clock timestamp AFTER invitation row lock is acquired
  v_now := clock_timestamp();

  IF v_inv.status = 'revoked' OR v_inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has been revoked.';
  END IF;

  IF v_inv.status = 'accepted' OR v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation token has already been used.';
  END IF;

  IF v_inv.expires_at <= v_now OR v_inv.status = 'expired' THEN
    UPDATE public.tenant_invitations SET status = 'expired' WHERE id = v_inv.id;
    RAISE EXCEPTION 'Invitation token has expired.';
  END IF;

  IF lower(v_inv.tenant_gmail) <> v_confirmed_email THEN
    RAISE EXCEPTION 'Authenticated Gmail does not match invited tenant Gmail.';
  END IF;

  -- Mark invitation accepted (single-use)
  UPDATE public.tenant_invitations
  SET status = 'accepted',
      accepted_at = v_now,
      accepted_by_user_id = v_uid
  WHERE id = v_inv.id;

  -- Perform privileged role transition via narrow NOLOGIN role-owned helper
  PERFORM public._apply_tenant_role_transition(v_uid, v_inv.tenant_login_id);

  INSERT INTO public.property_memberships (
    property_id, user_id, owner_id, role, resident_id, meter_id, status
  )
  VALUES (
    v_inv.property_id, v_uid, v_inv.invited_by, 'tenant', v_inv.resident_id, v_inv.meter_id, 'active'
  )
  ON CONFLICT (property_id, user_id) DO UPDATE
    SET status = 'active',
        resident_id = COALESCE(EXCLUDED.resident_id, public.property_memberships.resident_id),
        meter_id = COALESCE(EXCLUDED.meter_id, public.property_memberships.meter_id)
  RETURNING id INTO v_membership_id;

  RETURN v_membership_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_tenant_invitation(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_tenant_invitation(TEXT) TO authenticated;
