# DPDC Bill Manager 2.0 — v3.0 PIM Authorization Scope & Zero-Regression Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.0` *(Updated in `v3.1` by `FINAL_V31_PIM_BACKFILL_PRECONDITION_AUDIT.md` requiring pre-migration `public.users` classification & fail-safe abort on ambiguous/conflicting accounts — Phase B1 NOT Approved)*

---

## 1. Existing 1.0 PIM Behavior vs v2.9 Hardening

In DPDC 1.0 (`001_initial_schema.sql`, `004_phase7_pim_enhancements.sql`, `005_phase11_cloud_sync_rls_storage.sql`), Personal Information Manager (PIM) tables (`information_categories`, `personal_information`, `information_tags`, `information_tag_relations`, `information_attachments`, `information_versions`, `recycle_bin`, `backup_records`) and Storage buckets (`dpdc-attachments`, `dpdc-backups`) used `auth.uid() = user_id` (and `auth.uid()::text = (storage.foldername(name))[1]`).

In `ROLE_PERMISSION_MATRIX.md` and `REVISED_SECURITY_AND_RLS_PLAN.md`, PIM is defined strictly as an **Owner-Only Private Vault**.

### Why v2.9 Added `owner_memberships` Requirement
Without requiring an active `public.owner_memberships` row, any authenticated user — including a **Tenant-only** account, **Manager-only** account, or **Orphaned Auth user** — could insert/read rows under their own `auth.uid()` in `personal_information`, `dpdc-attachments`, and `dpdc-backups`.

---

## 2. Guaranteeing Zero Feature Regression for Existing 1.0 Owners

To enforce Owner-only PIM isolation **without breaking any existing 1.0 Owner**:

1. **Migration `006` Backfill (Existing 1.0 Owners):**
   - `006_phase_b1_multi_property_security_foundation.sql` **must** backfill an active `public.owner_memberships (user_id, status = 'active')` row for every existing `public.users` account prior to enabling the hardened PIM and Storage policies.
2. **New Owner Registration / Property Creation:**
   - `on_auth_user_created` **never** creates `public.owner_memberships` (because the same trigger fires during Tenant provisioning).
   - Instead, standard Owner sign-up / first-property creation (`create_owner_account_and_property` or Owner onboarding RPC) atomically inserts `public.owner_memberships (user_id = auth.uid(), status = 'active')`.
3. **Local-Only Owner Mode (No Supabase Auth):**
   - Local Dexie PIM continues working identically offline; cloud sync is only invoked when an authenticated Owner has an active `owner_memberships` row.

---

## 3. Exact PIM & Vault Access Matrix Across All Account Types

| Account Type | `owner_memberships` State | `personal_information` & PIM Tables | `dpdc-attachments` & `dpdc-backups` | Rationale |
| :--- | :---: | :---: | :---: | :--- |
| **Existing 1.0 Owner (Backfilled)** | `status = 'active'` | **ALLOW** (Own `user_id` only) | **ALLOW** (Own folder `[1] = auth.uid()` only) | Zero regression from 1.0; full private Owner vault preserved. |
| **New 2.0 Owner** | `status = 'active'` | **ALLOW** (Own `user_id` only) | **ALLOW** (Own folder `[1] = auth.uid()` only) | Granted at Owner onboarding / first property creation. |
| **Multi-Property User (Owner of Prop A + Tenant of Prop B)** | `status = 'active'` | **ALLOW** (Own `user_id` only) | **ALLOW** (Own folder `[1] = auth.uid()` only) | Own private PIM vault only; zero access to Prop B Owner's PIM or backups. |
| **Tenant-Only User** | None | **DENY** | **DENY** | Tenants have no PIM vault and cannot upload/read Owner attachments or backups. |
| **Manager-Only User** | None | **DENY** | **DENY** | Managers have zero access to Owner's private PIM vault or backups. |
| **Orphaned Auth User** | None | **DENY** | **DENY** | `on_auth_user_created` never grants `owner_memberships`. |
| **Suspended Owner Account** | `status = 'suspended'` (and/or session revoked) | **DENY** | **DENY** | Policy explicitly requires `owner_memberships.status = 'active'` AND `is_current_session_valid()`. |
