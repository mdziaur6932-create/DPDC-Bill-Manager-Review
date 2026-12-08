-- Migration 007: Phase C1 Critical Remediation — Non-Login Role Transition & Trigger Hardening
-- Target: Supabase PostgreSQL 15+
-- Forward-only corrective migration preserving 001..006 history untouched.

-- 1. Create dedicated non-login, non-inheriting, non-bypassrls database role
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dpdc_role_transitioner') THEN
    CREATE ROLE dpdc_role_transitioner NOLOGIN NOINHERIT NOBYPASSRLS;
  END IF;
END $$;

-- Allow postgres (migration/RPC owner) to assign function ownership to dpdc_role_transitioner
GRANT dpdc_role_transitioner TO postgres;

-- Grant minimal privileges required by dpdc_role_transitioner to update public.users
GRANT USAGE ON SCHEMA public TO dpdc_role_transitioner;
GRANT SELECT, UPDATE (account_role, tenant_login_id) ON public.users TO dpdc_role_transitioner;

-- 2. Harden prevent_user_role_mutation() using PostgreSQL built-in current_user (never custom GUCs)
CREATE OR REPLACE FUNCTION public.prevent_user_role_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user NOT IN ('dpdc_role_transitioner', 'service_role', 'postgres', 'supabase_admin')
     AND current_setting('role', true) IS DISTINCT FROM 'service_role'
     AND NEW.account_role IS DISTINCT FROM OLD.account_role THEN
    RAISE EXCEPTION 'Account role cannot be modified directly by client.';
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Narrow SECURITY DEFINER helper owned by dpdc_role_transitioner (sets ONLY 'tenant')
CREATE OR REPLACE FUNCTION public._apply_tenant_role_transition(
  p_user_id UUID,
  p_tenant_login_id TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Role transition user mismatch.';
  END IF;

  UPDATE public.users
  SET account_role = 'tenant',
      tenant_login_id = COALESCE(NULLIF(trim(p_tenant_login_id), ''), tenant_login_id)
  WHERE id = p_user_id;
END;
$$;

ALTER FUNCTION public._apply_tenant_role_transition(UUID, TEXT) OWNER TO dpdc_role_transitioner;

REVOKE ALL ON FUNCTION public._apply_tenant_role_transition(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._apply_tenant_role_transition(UUID, TEXT) TO postgres;

-- 4. Update accept_tenant_invitation() to invoke _apply_tenant_role_transition after all checks pass
CREATE OR REPLACE FUNCTION public.accept_tenant_invitation(p_raw_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT := lower(COALESCE(auth.jwt() ->> 'email', ''));
  v_hash TEXT;
  v_inv public.tenant_invitations%ROWTYPE;
  v_membership_id UUID;
BEGIN
  IF v_uid IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'Authenticated session with verified email is required.';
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

  IF lower(v_inv.tenant_gmail) <> v_email THEN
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

REVOKE ALL ON FUNCTION public.accept_tenant_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_tenant_invitation(TEXT) TO authenticated;
