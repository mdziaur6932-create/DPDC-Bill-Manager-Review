-- Migration 006: Phase C1 Identity Binding, Owner-Tenant Memberships, Invitations & Scoped RLS
-- Target: Supabase PostgreSQL 15+
-- Note: Additive & non-destructive. Does not mutate existing owner records or historical snapshots.

-- 1. Extend public.users with explicit role and optional owner-assigned tenant_login_id
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS account_role TEXT NOT NULL DEFAULT 'owner'
    CHECK (account_role IN ('owner', 'tenant')),
  ADD COLUMN IF NOT EXISTS tenant_login_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_users_tenant_login_id
  ON public.users(lower(tenant_login_id))
  WHERE tenant_login_id IS NOT NULL AND tenant_login_id <> '';

-- Prevent client-side role escalation on public.users
CREATE OR REPLACE FUNCTION public.prevent_user_role_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role'
     AND NEW.account_role IS DISTINCT FROM OLD.account_role THEN
    RAISE EXCEPTION 'Account role cannot be modified directly by client.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_user_role_mutation ON public.users;
CREATE TRIGGER trg_prevent_user_role_mutation
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_role_mutation();

-- Auto-provision public.users when a new auth.users row is created (always defaults to 'owner')
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name, account_role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    'owner'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 2. Authoritative Property Memberships table
CREATE TABLE IF NOT EXISTS public.property_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'tenant')),
  resident_id UUID REFERENCES public.residents(id) ON DELETE SET NULL,
  meter_id UUID REFERENCES public.meters(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (property_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_user_status
  ON public.property_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_memberships_property_status
  ON public.property_memberships(property_id, status);
CREATE INDEX IF NOT EXISTS idx_memberships_meter
  ON public.property_memberships(meter_id);
CREATE INDEX IF NOT EXISTS idx_memberships_resident
  ON public.property_memberships(resident_id);

DROP TRIGGER IF EXISTS trg_memberships_updated_at ON public.property_memberships;
CREATE TRIGGER trg_memberships_updated_at
  BEFORE UPDATE ON public.property_memberships
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Single-use Cryptographic Tenant Invitations table (stores SHA-256 token_hash only)
CREATE TABLE IF NOT EXISTS public.tenant_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  resident_id UUID REFERENCES public.residents(id) ON DELETE SET NULL,
  meter_id UUID REFERENCES public.meters(id) ON DELETE SET NULL,
  tenant_gmail TEXT NOT NULL CHECK (position('@' IN tenant_gmail) > 1),
  tenant_login_id TEXT,
  token_hash TEXT NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  invited_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_invite_per_property_gmail
  ON public.tenant_invitations(property_id, lower(tenant_gmail))
  WHERE status = 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_invite_login_id
  ON public.tenant_invitations(lower(tenant_login_id))
  WHERE status = 'pending' AND tenant_login_id IS NOT NULL AND tenant_login_id <> '';

CREATE INDEX IF NOT EXISTS idx_invitations_owner_status
  ON public.tenant_invitations(invited_by, status);

DROP TRIGGER IF EXISTS trg_invitations_updated_at ON public.tenant_invitations;
CREATE TRIGGER trg_invitations_updated_at
  BEFORE UPDATE ON public.tenant_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. SECURITY DEFINER RLS Helper Functions (avoid recursive RLS evaluation)
-- Elevated execution is required so RLS policies on properties/meters/bills/payments
-- can check property_memberships without triggering infinite RLS recursion.

CREATE OR REPLACE FUNCTION public.is_property_owner(
  p_property_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.properties p
    WHERE p.id = p_property_id
      AND p.user_id = p_user_id
      AND p.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.has_active_tenant_membership(
  p_property_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.property_memberships m
    WHERE m.property_id = p_property_id
      AND m.user_id = p_user_id
      AND m.role = 'tenant'
      AND m.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_tenant_read_meter(
  p_meter_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.property_memberships m
    WHERE m.user_id = p_user_id
      AND m.role = 'tenant'
      AND m.status = 'active'
      AND m.meter_id = p_meter_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_tenant_read_resident(
  p_resident_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.property_memberships m
    WHERE m.user_id = p_user_id
      AND m.role = 'tenant'
      AND m.status = 'active'
      AND m.resident_id = p_resident_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_tenant_read_bill(
  p_meter_id UUID,
  p_resident_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.property_memberships m
    WHERE m.user_id = p_user_id
      AND m.role = 'tenant'
      AND m.status = 'active'
      AND (
        m.meter_id = p_meter_id
        OR (p_resident_id IS NOT NULL AND m.resident_id = p_resident_id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_tenant_read_payment(
  p_resident_id UUID,
  p_bill_result_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.property_memberships m
    LEFT JOIN public.bill_results br ON br.id = p_bill_result_id
    WHERE m.user_id = p_user_id
      AND m.role = 'tenant'
      AND m.status = 'active'
      AND (
        (p_resident_id IS NOT NULL AND m.resident_id = p_resident_id)
        OR (br.id IS NOT NULL AND (m.meter_id = br.meter_id OR (br.resident_id IS NOT NULL AND m.resident_id = br.resident_id)))
      )
  );
$$;

-- Atomic, single-use, Gmail-bound invitation acceptance RPC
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

  -- Set account_role = 'tenant' via elevated context (protected from direct client mutation)
  UPDATE public.users
  SET account_role = 'tenant',
      tenant_login_id = COALESCE(NULLIF(trim(v_inv.tenant_login_id), ''), tenant_login_id)
  WHERE id = v_uid;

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

REVOKE ALL ON FUNCTION public.is_property_owner(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_active_tenant_membership(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_tenant_read_meter(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_tenant_read_resident(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_tenant_read_bill(UUID, UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_tenant_read_payment(UUID, UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_tenant_invitation(TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_property_owner(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_active_tenant_membership(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_tenant_read_meter(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_tenant_read_resident(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_tenant_read_bill(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_tenant_read_payment(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_tenant_invitation(TEXT) TO authenticated;

-- 5. Row Level Security Policies

-- property_memberships
ALTER TABLE public.property_memberships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS memberships_owner_all ON public.property_memberships;
DROP POLICY IF EXISTS memberships_tenant_select ON public.property_memberships;

CREATE POLICY memberships_owner_all ON public.property_memberships
  FOR ALL
  USING (auth.uid() = owner_id AND public.is_property_owner(property_id))
  WITH CHECK (auth.uid() = owner_id AND public.is_property_owner(property_id));

CREATE POLICY memberships_tenant_select ON public.property_memberships
  FOR SELECT
  USING (auth.uid() = user_id AND role = 'tenant');

-- tenant_invitations (Owner manages; Tenant has NO direct table access)
ALTER TABLE public.tenant_invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS invitations_owner_all ON public.tenant_invitations;

CREATE POLICY invitations_owner_all ON public.tenant_invitations
  FOR ALL
  USING (auth.uid() = invited_by AND public.is_property_owner(property_id))
  WITH CHECK (auth.uid() = invited_by AND public.is_property_owner(property_id));

-- properties: Owner full CRUD + Tenant SELECT on active membership
DROP POLICY IF EXISTS properties_owner_policy ON public.properties;
DROP POLICY IF EXISTS properties_owner_all ON public.properties;
DROP POLICY IF EXISTS properties_tenant_select ON public.properties;

CREATE POLICY properties_owner_all ON public.properties
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY properties_tenant_select ON public.properties
  FOR SELECT
  USING (deleted_at IS NULL AND public.has_active_tenant_membership(id));

-- meters: Owner full CRUD + Tenant SELECT only on their assigned meter
DROP POLICY IF EXISTS meters_owner_policy ON public.meters;
DROP POLICY IF EXISTS meters_owner_all ON public.meters;
DROP POLICY IF EXISTS meters_tenant_select ON public.meters;

CREATE POLICY meters_owner_all ON public.meters
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY meters_tenant_select ON public.meters
  FOR SELECT
  USING (deleted_at IS NULL AND public.can_tenant_read_meter(id));

-- residents: Owner full CRUD + Tenant SELECT only on their own resident record
DROP POLICY IF EXISTS residents_owner_policy ON public.residents;
DROP POLICY IF EXISTS residents_owner_all ON public.residents;
DROP POLICY IF EXISTS residents_tenant_select ON public.residents;

CREATE POLICY residents_owner_all ON public.residents
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY residents_tenant_select ON public.residents
  FOR SELECT
  USING (deleted_at IS NULL AND public.can_tenant_read_resident(id));

-- meter_readings: Owner full CRUD + Tenant SELECT only on their assigned meter's readings
DROP POLICY IF EXISTS meter_readings_owner_policy ON public.meter_readings;
DROP POLICY IF EXISTS meter_readings_owner_all ON public.meter_readings;
DROP POLICY IF EXISTS meter_readings_tenant_select ON public.meter_readings;

CREATE POLICY meter_readings_owner_all ON public.meter_readings
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY meter_readings_tenant_select ON public.meter_readings
  FOR SELECT
  USING (deleted_at IS NULL AND public.can_tenant_read_meter(meter_id));

-- billing_cycles: Owner full CRUD + Tenant SELECT only finalized/closed cycles of assigned property
DROP POLICY IF EXISTS billing_cycles_owner_policy ON public.billing_cycles;
DROP POLICY IF EXISTS billing_cycles_owner_all ON public.billing_cycles;
DROP POLICY IF EXISTS billing_cycles_tenant_select ON public.billing_cycles;

CREATE POLICY billing_cycles_owner_all ON public.billing_cycles
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY billing_cycles_tenant_select ON public.billing_cycles
  FOR SELECT
  USING (
    deleted_at IS NULL
    AND status IN ('finalized', 'closed')
    AND public.has_active_tenant_membership(property_id)
  );

-- bill_results: Owner full CRUD + Tenant SELECT strictly scoped to their meter_id/resident_id
DROP POLICY IF EXISTS bill_results_owner_policy ON public.bill_results;
DROP POLICY IF EXISTS bill_results_owner_all ON public.bill_results;
DROP POLICY IF EXISTS bill_results_tenant_select ON public.bill_results;

CREATE POLICY bill_results_owner_all ON public.bill_results
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY bill_results_tenant_select ON public.bill_results
  FOR SELECT
  USING (deleted_at IS NULL AND public.can_tenant_read_bill(meter_id, resident_id));

-- payments: Owner full CRUD + Tenant SELECT strictly scoped to their resident_id/bill_result_id
DROP POLICY IF EXISTS payments_owner_policy ON public.payments;
DROP POLICY IF EXISTS payments_owner_all ON public.payments;
DROP POLICY IF EXISTS payments_tenant_select ON public.payments;

CREATE POLICY payments_owner_all ON public.payments
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY payments_tenant_select ON public.payments
  FOR SELECT
  USING (deleted_at IS NULL AND public.can_tenant_read_payment(resident_id, bill_result_id));
