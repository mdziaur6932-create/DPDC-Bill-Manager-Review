# DPDC Bill Manager 2.0 — Final Database Schema & Constraints Specification

**Project Root:** `D:\All APK\DPDC`  
**Canonical Migration:** `006_phase_b1_multi_property_security_foundation.sql` (Phase B1) & `007_phase_c_tenant_rls_and_storage.sql` (Phase C/G).

---

## 1. Canonical Identity & Membership Tables

1. **`public.users`** *(Canonical Profile Table — no `profiles` table, no global auth role)*
   - Existing (`001`): `id UUID PK REFERENCES auth.users(id) ON DELETE CASCADE`, `email UNIQUE`, `full_name`, `language`, `theme`, `created_at`, `updated_at`.
   - Additive (`006`): `phone TEXT NOT NULL DEFAULT ''` (non-authoritative profile metadata only).
2. **`public.owner_memberships`** *(Owner-account metadata only, non-authoritative for per-property RLS)*
   - `id UUID PK`, `user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE`, `business_name TEXT NOT NULL DEFAULT ''`, `status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended'))`, `created_at`, `updated_at`.
3. **`public.property_memberships`** *(SINGLE Authoritative Per-Property Authorization Table)*
   - `id UUID PK`, `property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE`, `user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE`, `role TEXT NOT NULL CHECK (role IN ('owner', 'tenant', 'manager'))`, `permissions_json JSONB NOT NULL DEFAULT '{}'::JSONB`, `status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'historical', 'suspended', 'inactive', 'pending'))`, `granted_by UUID REFERENCES public.users(id)`, `created_at`, `updated_at`.
   - `UNIQUE (property_id, user_id, role)`.
   - `CHECK (jsonb_typeof(permissions_json) = 'object')`.
4. **`private.tenant_login_aliases`** *(Private Schema — Never Exposed to PostgREST; `REVOKE ALL` from `PUBLIC, anon, authenticated`)*
   - `id UUID PK`, `auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE`, `normalized_username TEXT NOT NULL UNIQUE`, `display_username TEXT NOT NULL`, `created_by_owner_id UUID NOT NULL REFERENCES public.users(id)`, `last_property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL`, `status TEXT NOT NULL DEFAULT 'pending_activation' CHECK (status IN ('pending_activation','active','suspended','archived'))`, `must_change_password BOOLEAN NOT NULL DEFAULT TRUE`, `temp_password_expires_at TIMESTAMPTZ`, `failed_login_attempts INTEGER NOT NULL DEFAULT 0`, `locked_until TIMESTAMPTZ`, `created_at`, `updated_at`.
   - Enforces 1-to-1 alias-to-`auth.users.id`, no password column, and no public email lookup.

---

## 2. Database-Level Hierarchy & Relationship Constraints

To prevent cross-property mismatches at the SQL engine level (not just client UI), add composite unique keys `(id, property_id)` on `floors`, `units`, `meters`, and `tenancies`:

| Relationship | Database-Level Enforcement (`006`) |
| :--- | :--- |
| **Owner ↔ Property** | `properties.owner_id` kept in sync with active `'owner'` row in `property_memberships` via trigger; conflict = `DENY` in RLS. |
| **Property → Floor** | `floors(property_id)` FK to `properties(id)` `ON DELETE RESTRICT`; `UNIQUE (id, property_id)`, `UNIQUE (property_id, floor_number) WHERE deleted_at IS NULL`. |
| **Floor → Unit (Flat)** | `units(floor_id, property_id)` composite FK to `floors(id, property_id)` `ON DELETE RESTRICT`; `UNIQUE (id, property_id)`, `UNIQUE (property_id, unit_number) WHERE deleted_at IS NULL`. |
| **Main & Submeters** | `meters(property_id)` FK to `properties(id)`; `meters(unit_id, property_id)` nullable composite FK to `units(id, property_id)`. Trigger `trg_validate_meter_hierarchy`: if `meter_type = 'sub'` and `parent_meter_id IS NOT NULL`, parent must be `meter_type = 'main'` in the **same `property_id`**; `meter_type = 'main'` must have `parent_meter_id IS NULL` and `unit_id IS NULL`. Multiple `'main'` meters per property allowed. |
| **Tenancy Uniqueness & Dates** | `tenancies(unit_id, property_id)` composite FK to `units(id, property_id)` `ON DELETE RESTRICT`; `CHECK (move_out_date IS NULL OR move_in_date IS NULL OR move_out_date >= move_in_date)`. Partial unique index `uniq_active_tenancy_per_unit ON public.tenancies(unit_id) WHERE status = 'active' AND deleted_at IS NULL`. Composite `UNIQUE (id, property_id, unit_id, tenant_user_id)` on `tenancies`. |
| **Billing Cycle ↔ Main Meter** | `billing_cycles(main_meter_id, property_id)` composite FK to `meters(id, property_id)`; trigger enforces `main_meter_id` has `meter_type = 'main'`. |
| **Bill Results ↔ Tenancy Integrity** | `bill_results` adds `property_id`, `unit_id`, `tenancy_id`, `tenant_user_id`, `source_type ('automatic'|'manual')`, `bill_status ('draft'|'calculated'|'pending_approval'|'approved'|'published'|'partially_paid'|'paid'|'voided')`, `published_at`, `published_by`, `current_revision_number`, `void_reason`. Composite FK `(tenancy_id, property_id, unit_id, tenant_user_id)` to `tenancies(id, property_id, unit_id, tenant_user_id)` `ON DELETE RESTRICT` when `tenancy_id IS NOT NULL`. Trigger `trg_lock_bill_tenant_identity` forbids changing `tenancy_id` or `tenant_user_id` once `bill_status IN ('published', 'partially_paid', 'paid')`. |
| **Sync Metadata Drift Fix** | `ALTER TABLE public.sync_metadata DROP CONSTRAINT ...` and re-add: `operation IN ('upsert', 'delete', 'restore', 'permanent_delete')` and `sync_status IN ('pending', 'synced', 'conflict', 'failed')`. |
| **Finalized Financial Protection** | `bill_results`, `bill_line_items`, `bill_adjustments`, `bill_revisions`, and `payments` use `ON DELETE RESTRICT` on financial parent keys (`billing_cycles`, `bill_results`, `tenancies`, `units`). |
