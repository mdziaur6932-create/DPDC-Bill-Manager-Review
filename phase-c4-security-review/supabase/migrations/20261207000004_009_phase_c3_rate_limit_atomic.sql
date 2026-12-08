-- Migration 009: Phase C3 Atomic Dual Rate-Limiting (Login-Key + IP) for tenant-login-by-id
-- Target: Supabase PostgreSQL 15+
-- Forward-only migration preserving 001..008 untouched.

CREATE OR REPLACE FUNCTION public.check_and_record_tenant_login_attempt(
  p_login_key TEXT,
  p_ip_address TEXT,
  p_window_minutes INTEGER DEFAULT 15,
  p_max_login_attempts INTEGER DEFAULT 5,
  p_max_ip_attempts INTEGER DEFAULT 20
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_window_start TIMESTAMPTZ := v_now - make_interval(mins => GREATEST(1, p_window_minutes));
  v_login TEXT := lower(trim(COALESCE(p_login_key, '')));
  v_ip TEXT := trim(COALESCE(p_ip_address, 'unknown'));
  v_login_count INTEGER;
  v_ip_count INTEGER;
BEGIN
  -- Serialize concurrent checks for the same login_key and IP address
  PERFORM pg_advisory_xact_lock(hashtext('login:' || v_login));
  PERFORM pg_advisory_xact_lock(hashtext('ip:' || v_ip));

  SELECT COUNT(*) INTO v_login_count
  FROM public.tenant_login_attempts
  WHERE login_key = v_login
    AND succeeded = FALSE
    AND attempted_at >= v_window_start;

  SELECT COUNT(*) INTO v_ip_count
  FROM public.tenant_login_attempts
  WHERE ip_address = v_ip
    AND succeeded = FALSE
    AND attempted_at >= v_window_start;

  IF v_login_count >= p_max_login_attempts OR v_ip_count >= p_max_ip_attempts THEN
    RETURN FALSE;
  END IF;

  -- Record the attempt optimistically as failed; caller marks succeeded = TRUE on auth pass
  INSERT INTO public.tenant_login_attempts (login_key, ip_address, attempted_at, succeeded)
  VALUES (v_login, v_ip, v_now, FALSE);

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_record_tenant_login_attempt(TEXT, TEXT, INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_record_tenant_login_attempt(TEXT, TEXT, INTEGER, INTEGER, INTEGER)
  TO service_role;
