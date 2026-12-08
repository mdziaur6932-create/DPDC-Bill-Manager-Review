-- Migration 011: Phase C4 Security Remediation (Findings L-1, M-1, M-2)
-- Target: Supabase PostgreSQL 15+
-- Forward-only migration preserving 001..010 untouched.

-- ============================================================================
-- 1. Fix L-1: Prevent public.users self-deletion & owner re-creation
-- ============================================================================

-- Replace permissive FOR ALL policy (from Migration 001) with explicit SELECT & UPDATE only
DROP POLICY IF EXISTS users_self_policy ON public.users;
DROP POLICY IF EXISTS users_self_select ON public.users;
DROP POLICY IF EXISTS users_self_update ON public.users;

CREATE POLICY users_self_select ON public.users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY users_self_update ON public.users
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Explicitly revoke direct INSERT/DELETE from anon and authenticated;
-- handle_new_auth_user (SECURITY DEFINER owned by postgres) & service_role remain unaffected.
REVOKE INSERT, DELETE ON public.users FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.users TO authenticated;
GRANT ALL ON public.users TO service_role;

-- Harden prevent_user_role_mutation() to protect both account_role and tenant_login_id
CREATE OR REPLACE FUNCTION public.prevent_user_role_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user NOT IN ('dpdc_role_transitioner', 'service_role', 'postgres', 'supabase_admin')
     AND (
       NEW.account_role IS DISTINCT FROM OLD.account_role
       OR NEW.tenant_login_id IS DISTINCT FROM OLD.tenant_login_id
     ) THEN
    RAISE EXCEPTION 'Account role and tenant login ID cannot be modified directly by client.';
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. Fix M-1: Reject expired pending reservations in finalize_tenant_login_attempt
-- ============================================================================

ALTER TABLE public.tenant_login_attempts
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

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
  v_now TIMESTAMPTZ := NOW();
  v_ttl_seconds INTEGER := GREATEST(10, COALESCE(p_reservation_ttl_seconds, 120));
  v_window_start TIMESTAMPTZ := v_now - make_interval(mins => GREATEST(1, p_window_minutes));
  v_pending_cutoff TIMESTAMPTZ := v_now - make_interval(secs => v_ttl_seconds);
  v_expires_at TIMESTAMPTZ := v_now + make_interval(secs => v_ttl_seconds);
  v_login TEXT := lower(trim(COALESCE(p_login_key, '')));
  v_ip TEXT := NULLIF(trim(COALESCE(p_ip_address, '')), '');
  v_login_count INTEGER;
  v_ip_count INTEGER;
  v_attempt_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('login:' || v_login));
  IF v_ip IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('ip:' || v_ip));
  END IF;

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
  v_now TIMESTAMPTZ := NOW();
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
-- 3. Fix M-2: Require confirmed email in auth.users during invitation acceptance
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

  IF v_inv.status = 'revoked' OR v_inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has been revoked.';
  END IF;

  IF v_inv.status = 'accepted' OR v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation token has already been used.';
  END IF;

  IF v_inv.expires_at <= NOW() OR v_inv.status = 'expired' THEN
    UPDATE public.tenant_invitations SET status = 'expired' WHERE id = v_inv.id;
    RAISE EXCEPTION 'Invitation token has expired.';
  END IF;

  IF lower(v_inv.tenant_gmail) <> v_confirmed_email THEN
    RAISE EXCEPTION 'Authenticated Gmail does not match invited tenant Gmail.';
  END IF;

  -- Mark invitation accepted (single-use)
  UPDATE public.tenant_invitations
  SET status = 'accepted',
      accepted_at = NOW(),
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
