# DPDC Bill Manager 2.0 — v3.0 Policy-by-Policy RLS & Storage Matrix

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.0` *(Expanded into the exhaustive non-grouped inventory in `FINAL_V31_EXHAUSTIVE_RLS_STORAGE_POLICY_INVENTORY.md` — Phase B1 NOT Approved)*

> **Evidence Distinction:**  
> - **Inspected (`001`–`005`):** Directly verified in `database/migrations/001_initial_schema.sql`–`005_phase11_cloud_sync_rls_storage.sql`. Currently uses `auth.uid() = user_id` / `auth.uid() = id` / `storage.foldername(name)[1]` without multi-property or `is_current_session_valid()` checks.  
> - **Specified Only (Planned `006`/`007`):** Target hardened policies to be implemented in Phase B1 (`006`) and Phase C/G (`007`). Not yet present in `database/migrations/`.

---

## 1. Inspected Existing Policies (`database/migrations/001`–`005`)

| Table / Bucket | Inspected SQL Policy Name | Migration | Operations | Current Condition (`001`–`005`) | Planned Hardening (`006`/`007`) |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `public.users` | `users_self_policy` | `001` | `ALL` | `auth.uid() = id` | Add `is_current_session_valid()` + Owner/Tenant/Manager profile read scope (`006`) |
| `public.properties`, `meters`, `billing_cycles`, `meter_readings`, `recharges`, `tariff_slabs`, `charge_items`, `charge_allocations`, `emergency_allocations`, `bill_results`, `payments` | `<tbl>_owner_policy` (11 tables) | `001` | `ALL` | `auth.uid() = user_id` | Replace with `006`/`007` split Owner/Tenant/Manager policies + `is_current_session_valid()` |
| `public.residents` | `residents_owner_policy` | `001` | `ALL` | `auth.uid() = user_id` | Replace with property-scoped Owner/Manager policies (`006`) |
| `public.submeter_assignments` | `submeter_assignments_owner_policy` | `002` | `ALL` | `auth.uid() = user_id` | Replace with `is_property_owner` + `is_current_session_valid()` (`006`) |
| `public.information_categories`, `personal_information`, `information_tags`, `information_tag_relations`, `information_attachments`, `recycle_bin`, `backup_records` | `<tbl>_owner_policy` (7 tables) | `001` | `ALL` | `auth.uid() = user_id` | Add `is_active_owner()` + `is_current_session_valid()` (`006`) |
| `public.information_versions` | `information_versions_owner_policy` | `004` | `ALL` | `auth.uid() = user_id` | Add `is_active_owner()` + `is_current_session_valid()` (`006`) |
| `public.sync_metadata`, `sync_history` | `sync_metadata_owner_policy`, `sync_history_owner_policy` | `001`, `005` | `ALL` | `auth.uid() = user_id` | Add `is_current_session_valid()` + role-appropriate scope (`006`) |
| `public.audit_logs` | `audit_logs_select_owner`, `audit_logs_insert_owner` | `005` | `SELECT`, `INSERT` | `auth.uid() = user_id` (trigger blocks `UPDATE`/`DELETE`) | Add `is_current_session_valid()` (`006`) |
| `storage.objects` (`dpdc-attachments`, `dpdc-backups`) | `dpdc_private_storage_select`, `_insert`, `_update`, `_delete` | `005` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `bucket_id IN (...) AND auth.uid()::text = (storage.foldername(name))[1]` | Add `is_active_owner()` + `is_current_session_valid()` (`006`/`007`) |

---

## 2. Target Policy-by-Policy Matrix — Specified Only (Planned `006`/`007`)

*(Every policy below requires `public.is_current_session_valid()` — including freshness `(last_verified_at + max_verification_age) > pg_catalog.now()`, `auth.sessions`, and `min_session_created_at`.)*

| Table / Bucket | Planned SQL Policy Name | Op | Required Helper | Ownership / Membership Condition | Session Validity | Owner | Tenant | Manager | Orphan |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `public.owner_memberships` | `owner_memberships_self_select` | `SELECT` | `is_current_session_valid()` | `user_id = auth.uid()` | Yes | Allow (own) | Deny (none) | Deny (none) | Deny |
| `public.property_memberships` | `property_memberships_select` | `SELECT` | `is_property_owner` / self | `user_id = auth.uid() OR is_property_owner(property_id)` | Yes | Allow | Allow (own) | Allow (own) | Deny |
| `public.property_memberships` | `property_memberships_owner_write` | `INSERT/UPDATE/DELETE` | `is_property_owner(property_id)` | Active `'owner'` membership + `properties.owner_id` match | Yes | Allow | Deny | Deny | Deny |
| `public.properties`, `floors`, `units`, `meters` | `<tbl>_owner_all` | `ALL` | `is_property_owner(property_id)` | Active `'owner'` in `property_memberships` | Yes | Allow | Deny | Deny | Deny |
| `public.floors`, `units` | `<tbl>_tenant_select` | `SELECT` | `can_access_tenancy` + `has_completed_password_setup()` | Active/historical `tenancies` for `auth.uid()` | Yes | Allow | Allow (own unit) | Scope-gated | Deny |
| `public.tenancies` | `tenancies_owner_all` | `ALL` | `is_property_owner(property_id)` | Active `'owner'` membership | Yes | Allow | Deny | Deny | Deny |
| `public.tenancies` | `tenancies_tenant_select` | `SELECT` | `has_completed_password_setup()` | `tenant_user_id = auth.uid() AND status IN ('active','historical')` | Yes | Allow | Allow (own) | Deny | Deny |
| `public.tenant_invitations` | `tenant_invitations_owner_all` | `ALL` | `is_property_owner(property_id)` | Active `'owner'` membership | Yes | Allow | Deny | Deny | Deny |
| `public.bill_results`, `bill_line_items`, `bill_adjustments`, `bill_revisions` | `<tbl>_owner_all` | `ALL` | `is_property_owner(property_id)` | Active `'owner'` membership (trigger locks finalized `bill_results`) | Yes | Allow | Deny | Deny | Deny |
| `public.bill_results`, `bill_line_items` | `<tbl>_tenant_select` | `SELECT` | `can_access_tenancy(tenancy_id)` + `has_completed_password_setup()` | `bill_status IN ('published','partially_paid','paid')` | Yes | Allow | Allow (own published) | Scope-gated | Deny |
| `public.payments` | `payments_owner_all` | `ALL` | `is_property_owner(property_id)` | Active `'owner'` membership | Yes | Allow | Deny | Deny | Deny |
| `public.payments` | `payments_tenant_select` | `SELECT` | `can_access_tenancy(tenancy_id)` + `has_completed_password_setup()` | Own tenancy only (no direct `INSERT`/`UPDATE` — `service_role` / Owner only) | Yes | Allow | Allow (own) | Scope-gated | Deny |
| `public.personal_information` + 7 PIM tables | `<tbl>_owner_vault_all` | `ALL` | `is_active_owner()` (`owner_memberships.status = 'active'`) | `auth.uid() = user_id AND is_active_owner()` | Yes | Allow (own) | Deny | Deny | Deny |
| `storage.objects` (`dpdc-attachments`, `dpdc-backups`) | `dpdc_owner_vault_storage_<op>` | `SELECT/INSERT/UPDATE/DELETE` | `is_active_owner()` | `bucket_id IN (...) AND auth.uid()::text = (storage.foldername(name))[1] AND is_active_owner()` | Yes | Allow (own) | Deny | Deny | Deny |
| `storage.objects` (`dpdc-bill-pdfs`) | `dpdc_bill_pdfs_owner_select_insert` | `SELECT/INSERT` | `is_property_owner((storage.foldername(name))[2]::uuid)` | Path `property/{pid}/tenancy/{tid}/bill/{bid}.pdf` | Yes | Allow | Deny | Deny | Deny |
| `storage.objects` (`dpdc-bill-pdfs`) | `dpdc_bill_pdfs_tenant_select` | `SELECT` | `can_access_tenancy((storage.foldername(name))[4]::uuid)` + `has_completed_password_setup()` | Corresponding `bill_results.bill_status IN ('published','partially_paid','paid')` | Yes | Allow | Allow (own published) | Deny | Deny |
| `private.*` (`tenant_login_aliases`, `user_session_controls`, `auth_policy_config`, `credential_rotation_attempts`) | *(No RLS policy; `REVOKE ALL` from `PUBLIC, anon, authenticated`)* | N/A | `service_role` / `SECURITY DEFINER` RPC only | Never exposed to PostgREST | N/A | Deny | Deny | Deny | Deny |
