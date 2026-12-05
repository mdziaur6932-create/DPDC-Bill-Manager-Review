# DPDC Bill Manager 2.0 — v4.2 Private Schema & RLS Evidence Inventory

**Document Version:** `4.2` *(Superseded by exhaustive object-by-object inventory in `v4.3/FINAL_V43_PRIVATE_SCHEMA_EVIDENCE_INVENTORY.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Complete Object, Owner, Grant & `search_path` Inventory

| Object / Category | Schema | Owner | `search_path` | `EXECUTE` / `USAGE` Grants | Direct/Indirect `private` Dependency |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **Table RLS Policies (`001`–`005` + planned `006`/`007`)** | `public` | Table owner | N/A | Evaluated for `authenticated` | **Indirect only** via `public.*` `SECURITY DEFINER` helpers (zero direct `private.*` calls). |
| **Storage Policies (`dpdc-attachments`, `dpdc-backups`, `dpdc-bill-pdfs`)** | `storage` | `supabase_storage_admin` / migration | N/A | Evaluated for `authenticated` | **Indirect only** via `public.is_current_session_valid()`, `is_active_owner()`, `is_property_owner()`, `can_access_tenancy()`. |
| **`public.is_current_session_valid()`, `is_property_owner()`, `can_access_tenancy()`, `has_completed_password_setup()`, `is_authorized_manager()`, `is_active_owner()`** | `public` | `postgres` (`SECURITY DEFINER`) | `SET search_path = ''` | `REVOKE ALL FROM PUBLIC; GRANT EXECUTE TO authenticated;` | Reads `private.user_session_controls`, `private.auth_policy_config`, `private.tenant_login_aliases` as **`postgres`** (caller needs zero `private` grants). |
| **`private.*` RPCs (`find_auth_user_by_saga_correlation`, `execute_identity_rebind_saga`, `mark_saga_recovery_required`, `set_auth_policy_max_age`, `verify_auth_policy_sync`, `provision_tenant_records`, `rotate_pending_tenant_credential`)** | `private` | `postgres` (`SECURITY DEFINER`) | `SET search_path = ''` | `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;` | Direct `private.*` access (`service_role` / `postgres` only). |
| **Triggers (`on_auth_user_created`, `trg_immutable_*`, `trg_lock_bill_tenant_identity`, `trg_validate_meter_hierarchy`)** | `public` / `auth` | `postgres` (`SECURITY DEFINER`) | `SET search_path = ''` | Internal trigger execution only | `on_auth_user_created` inserts `private.user_session_controls` as `postgres`. |
| **Edge Functions (`provision-tenant-account`, `recover-credential-rotation`, `complete-tenant-password-setup`, etc.)** | Backend | `service_role` | N/A | `service_role` (`USAGE ON SCHEMA private` granted) | Verifies caller JWT first, then calls `private.*` RPCs via `service_role`. |

---

## 2. Exact Access Path & Result Matrix

| Scenario | Exact Access Path | Expected Result |
| :--- | :--- | :--- |
| **Valid Owner** | `authenticated` -> `public` RLS -> `public.is_property_owner()` / `is_active_owner()` -> `public.is_current_session_valid()` -> reads `private.*` as `postgres` | **ALLOW** (own properties, PIM, attachments, backups) |
| **Valid Tenant** | `authenticated` -> `public`/`storage` RLS -> `public.can_access_tenancy()` -> `public.has_completed_password_setup()` + `public.is_current_session_valid()` | **ALLOW** (own published bills/PDFs; **DENY** PIM/backups/recharges) |
| **Orphan Auth User** | `authenticated` -> zero `property_memberships` / `owner_memberships` / `tenancies` | **DENY** across all tables, PIM, Storage, Edge Functions |
| **Suspended Account** | `owner_memberships.status = 'suspended'` or `property_memberships.status = 'suspended'` | **DENY** |
| **Revoked / `rotation_pending` Session** | `public.is_current_session_valid()` sees `is_permanently_revoked = TRUE` OR `rotation_pending = TRUE` OR missing `auth.sessions` -> `FALSE` | **DENY** across all REST, Storage (`createSignedUrl`), Edge Functions |
