-- Migration 010: Phase C3 Rate-Limit Reservation Lifecycle & Nullable Trusted IP
-- Target: Supabase PostgreSQL 15+
-- Forward-only migration preserving 001..009 untouched.

ALTER TABLE public.tenant_login_attempts
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'failed'
    CHECK (status IN ('pending', 'failed', 'succeeded')),
  ADD COLUMN IF NOT EXISTS finalized_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tenant_login_attempts_status_time
  ON public.tenant_login_attempts(login_key, status, attempted_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_login_attempts_ip_status_time
  ON public.tenant_login_attempts(ip_address, status, attempted_at DESC)
  WHERE ip_address <> '';

-- 1. Atomically reserve an attempt BEFORE password verification.
--    Counts both 'failed' attempts in window AND non-expired 'pending' reservations.
--    When p_ip_address IS NULL (no trusted edge IP), skips IP-bucket limiting to avoid shared 'unknown' DoS.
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
  v_window_start TIMESTAMPTZ := v_now - make_interval(mins => GREATEST(1, p_window_minutes));
  v_pending_cutoff TIMESTAMPTZ := v_now - make_interval(secs => GREATEST(10, p_reservation_ttl_seconds));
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
      OR (status = 'pending' AND attempted_at >= v_pending_cutoff)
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
        OR (status = 'pending' AND attempted_at >= v_pending_cutoff)
      );

    IF v_ip_count >= p_max_ip_attempts THEN
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO public.tenant_login_attempts (login_key, ip_address, attempted_at, succeeded, status)
  VALUES (v_login, COALESCE(v_ip, ''), v_now, FALSE, 'pending')
  RETURNING id INTO v_attempt_id;

  RETURN v_attempt_id;
END;
$$;

-- 2. Finalize a pending reservation exactly once (prevents replay/duplicate finalization).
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

  UPDATE public.tenant_login_attempts
  SET status = CASE WHEN p_succeeded THEN 'succeeded' ELSE 'failed' END,
      succeeded = p_succeeded,
      finalized_at = NOW()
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
