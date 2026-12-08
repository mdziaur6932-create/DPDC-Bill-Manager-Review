-- Migration 008: Phase C3 Tenant Invitation Management, Membership Status & Login Rate-Limit Table
-- Target: Supabase PostgreSQL 15+
-- Forward-only migration preserving 001..007 security controls untouched.

-- 1. Server-side rate-limit tracking for tenant-login-by-id Edge Function (service_role only)
CREATE TABLE IF NOT EXISTS public.tenant_login_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  login_key TEXT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '',
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  succeeded BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_tenant_login_attempts_key_time
  ON public.tenant_login_attempts(login_key, attempted_at DESC);

ALTER TABLE public.tenant_login_attempts ENABLE ROW LEVEL SECURITY;
-- Intentionally zero policies for anon/authenticated: only service_role (Edge Function) accesses this table.

-- 2. Owner-only RPC to revoke a pending tenant invitation
CREATE OR REPLACE FUNCTION public.revoke_tenant_invitation(p_invitation_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.tenant_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_inv
  FROM public.tenant_invitations
  WHERE id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found.';
  END IF;

  IF v_inv.invited_by <> v_uid OR NOT public.is_property_owner(v_inv.property_id, v_uid) THEN
    RAISE EXCEPTION 'Only the property owner can revoke this invitation.';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RETURN FALSE;
  END IF;

  UPDATE public.tenant_invitations
  SET status = 'revoked',
      revoked_at = NOW()
  WHERE id = v_inv.id;

  RETURN TRUE;
END;
$$;

-- 3. Owner-only RPC to suspend, revoke, or reactivate a property membership
CREATE OR REPLACE FUNCTION public.update_tenant_membership_status(
  p_membership_id UUID,
  p_status TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_mem public.property_memberships%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_status NOT IN ('active', 'suspended', 'revoked') THEN
    RAISE EXCEPTION 'Invalid membership status.';
  END IF;

  SELECT * INTO v_mem
  FROM public.property_memberships
  WHERE id = p_membership_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership not found.';
  END IF;

  IF v_mem.owner_id <> v_uid OR NOT public.is_property_owner(v_mem.property_id, v_uid) THEN
    RAISE EXCEPTION 'Only the property owner can update membership status.';
  END IF;

  UPDATE public.property_memberships
  SET status = p_status
  WHERE id = v_mem.id;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_tenant_invitation(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_tenant_membership_status(UUID, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.revoke_tenant_invitation(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_tenant_membership_status(UUID, TEXT) TO authenticated;
