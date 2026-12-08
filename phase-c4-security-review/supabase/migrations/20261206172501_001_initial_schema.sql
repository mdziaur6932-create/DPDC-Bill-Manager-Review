-- DPDC Electricity Bill Management System & Personal Information Manager
-- Migration 001: Initial 22-Table Normalized Schema + Indexes + RLS Policies
-- Target: Supabase PostgreSQL 15+

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Automatic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. users
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'bn')),
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. properties
CREATE TABLE IF NOT EXISTS public.properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 3. residents
CREATE TABLE IF NOT EXISTS public.residents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 4. meters
CREATE TABLE IF NOT EXISTS public.meters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  parent_meter_id UUID REFERENCES public.meters(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  meter_number TEXT NOT NULL DEFAULT '',
  meter_type TEXT NOT NULL CHECK (meter_type IN ('main', 'sub')),
  resident_id UUID REFERENCES public.residents(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 5. billing_cycles
CREATE TABLE IF NOT EXISTS public.billing_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  main_meter_id UUID NOT NULL REFERENCES public.meters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  previous_balance_paisa BIGINT NOT NULL DEFAULT 0 CHECK (previous_balance_paisa >= 0),
  remaining_balance_paisa BIGINT NOT NULL DEFAULT 0 CHECK (remaining_balance_paisa >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized')),
  finalized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 6. meter_readings
CREATE TABLE IF NOT EXISTS public.meter_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  billing_cycle_id UUID NOT NULL REFERENCES public.billing_cycles(id) ON DELETE CASCADE,
  meter_id UUID NOT NULL REFERENCES public.meters(id) ON DELETE CASCADE,
  previous_reading NUMERIC(14, 2) NOT NULL CHECK (previous_reading >= 0),
  current_reading NUMERIC(14, 2) NOT NULL CHECK (current_reading >= 0),
  consumption NUMERIC(14, 2) NOT NULL,
  is_correction BOOLEAN NOT NULL DEFAULT FALSE,
  correction_reason TEXT,
  reading_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT chk_reading_consumption CHECK (consumption >= 0 OR (is_correction = TRUE AND correction_reason IS NOT NULL))
);

-- 7. recharges
CREATE TABLE IF NOT EXISTS public.recharges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  billing_cycle_id UUID NOT NULL REFERENCES public.billing_cycles(id) ON DELETE CASCADE,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  recharge_date DATE NOT NULL,
  token_number TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 8. tariff_slabs
CREATE TABLE IF NOT EXISTS public.tariff_slabs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  slab_order INTEGER NOT NULL CHECK (slab_order >= 0),
  min_units NUMERIC(12, 2) NOT NULL CHECK (min_units >= 0),
  max_units NUMERIC(12, 2),
  rate_paisa_per_unit BIGINT NOT NULL CHECK (rate_paisa_per_unit >= 0),
  effective_from DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 9. charge_items
CREATE TABLE IF NOT EXISTS public.charge_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  billing_cycle_id UUID NOT NULL REFERENCES public.billing_cycles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('fixed', 'extra')),
  charge_type TEXT NOT NULL CHECK (charge_type IN ('demand', 'meter_rent', 'vat', 'other', 'extra')),
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa >= 0),
  allocation_method TEXT NOT NULL CHECK (allocation_method IN ('equal', 'proportional', 'manual', 'fixed_per_person')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 10. charge_allocations
CREATE TABLE IF NOT EXISTS public.charge_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  charge_item_id UUID NOT NULL REFERENCES public.charge_items(id) ON DELETE CASCADE,
  meter_id UUID NOT NULL REFERENCES public.meters(id) ON DELETE CASCADE,
  resident_id UUID REFERENCES public.residents(id) ON DELETE SET NULL,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 11. emergency_allocations
CREATE TABLE IF NOT EXISTS public.emergency_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  billing_cycle_id UUID NOT NULL REFERENCES public.billing_cycles(id) ON DELETE CASCADE,
  meter_id UUID NOT NULL REFERENCES public.meters(id) ON DELETE CASCADE,
  resident_id UUID REFERENCES public.residents(id) ON DELETE SET NULL,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 12. bill_results (immutable snapshots when is_locked = TRUE)
CREATE TABLE IF NOT EXISTS public.bill_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  billing_cycle_id UUID NOT NULL REFERENCES public.billing_cycles(id) ON DELETE CASCADE,
  meter_id UUID NOT NULL REFERENCES public.meters(id) ON DELETE CASCADE,
  resident_id UUID REFERENCES public.residents(id) ON DELETE SET NULL,
  usage_units NUMERIC(14, 2) NOT NULL CHECK (usage_units >= 0),
  energy_cost_paisa BIGINT NOT NULL CHECK (energy_cost_paisa >= 0),
  fixed_charge_paisa BIGINT NOT NULL CHECK (fixed_charge_paisa >= 0),
  extra_charge_paisa BIGINT NOT NULL CHECK (extra_charge_paisa >= 0),
  emergency_credit_paisa BIGINT NOT NULL CHECK (emergency_credit_paisa >= 0),
  total_bill_paisa BIGINT NOT NULL CHECK (total_bill_paisa >= 0),
  snapshot_json JSONB NOT NULL,
  is_locked BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 13. payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  bill_result_id UUID NOT NULL REFERENCES public.bill_results(id) ON DELETE CASCADE,
  resident_id UUID REFERENCES public.residents(id) ON DELETE SET NULL,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  payment_date DATE NOT NULL,
  method TEXT NOT NULL,
  reference TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 14. information_categories
CREATE TABLE IF NOT EXISTS public.information_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#0284c7',
  icon TEXT NOT NULL DEFAULT 'folder',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 15. personal_information
CREATE TABLE IF NOT EXISTS public.personal_information (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.information_categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  record_type TEXT NOT NULL DEFAULT 'note' CHECK (record_type IN ('note', 'document', 'checklist', 'reference', 'event', 'custom')),
  important_date DATE,
  is_favourite BOOLEAN NOT NULL DEFAULT FALSE,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_encrypted BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 16. information_tags
CREATE TABLE IF NOT EXISTS public.information_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 17. information_tag_relations
CREATE TABLE IF NOT EXISTS public.information_tag_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  information_id UUID NOT NULL REFERENCES public.personal_information(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.information_tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (information_id, tag_id)
);

-- 18. information_attachments
CREATE TABLE IF NOT EXISTS public.information_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  information_id UUID NOT NULL REFERENCES public.personal_information(id) ON DELETE CASCADE,
  original_filename TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size >= 0),
  storage_location TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 19. recycle_bin
CREATE TABLE IF NOT EXISTS public.recycle_bin (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  title_snapshot TEXT NOT NULL,
  payload_snapshot JSONB NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  restored_at TIMESTAMPTZ,
  purged_at TIMESTAMPTZ
);

-- 20. backup_records
CREATE TABLE IF NOT EXISTS public.backup_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  backup_type TEXT NOT NULL CHECK (backup_type IN ('local', 'cloud')),
  format_version TEXT NOT NULL,
  is_encrypted BOOLEAN NOT NULL DEFAULT FALSE,
  record_count INTEGER NOT NULL DEFAULT 0,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  checksum_sha256 TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. sync_metadata
CREATE TABLE IF NOT EXISTS public.sync_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
  local_version INTEGER NOT NULL DEFAULT 1,
  remote_version INTEGER NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'synced', 'conflict')),
  conflict_payload JSONB,
  last_synced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, entity_type, entity_id)
);

-- 22. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  details_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  device_info TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_properties_user_active ON public.properties(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_meters_user_active ON public.meters(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_residents_user_active ON public.residents(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_cycles_user_active ON public.billing_cycles(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_readings_cycle_meter ON public.meter_readings(billing_cycle_id, meter_id);
CREATE INDEX IF NOT EXISTS idx_bill_results_cycle ON public.bill_results(billing_cycle_id, meter_id);
CREATE INDEX IF NOT EXISTS idx_pim_user_active ON public.personal_information(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_pim_category ON public.personal_information(user_id, category_id);
CREATE INDEX IF NOT EXISTS idx_pim_attachments_info ON public.information_attachments(information_id);
CREATE INDEX IF NOT EXISTS idx_sync_user_status ON public.sync_metadata(user_id, sync_status);
CREATE INDEX IF NOT EXISTS idx_audit_user_created ON public.audit_logs(user_id, created_at DESC);

-- Enable Row Level Security (RLS) on all 22 tables
DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'properties', 'residents', 'meters', 'billing_cycles', 'meter_readings',
    'recharges', 'tariff_slabs', 'charge_items', 'charge_allocations',
    'emergency_allocations', 'bill_results', 'payments',
    'information_categories', 'personal_information', 'information_tags',
    'information_tag_relations', 'information_attachments', 'recycle_bin',
    'backup_records', 'sync_metadata', 'audit_logs'
  ];
BEGIN
  ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS users_self_policy ON public.users;
  CREATE POLICY users_self_policy ON public.users
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_policy ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_owner_policy ON public.%I USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      tbl, tbl
    );
  END LOOP;
END $$;
