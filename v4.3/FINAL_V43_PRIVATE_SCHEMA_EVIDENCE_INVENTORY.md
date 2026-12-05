# DPDC Bill Manager 2.0 — v4.3 Exhaustive Private Schema & RLS Evidence Inventory

**Document Version:** `4.3` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Tier 1 — Verified From Inspected Migrations (`database/migrations/001`–`005`)

- **25 Inspected Tables & 27 Inspected Table Policies:**
  - `001_initial_schema.sql`: `public.users` (`users_self_policy`), `public.properties` (`properties_owner_policy`), `public.residents` (`residents_owner_policy`), `public.meters` (`meters_owner_policy`), `public.billing_cycles` (`billing_cycles_owner_policy`), `public.meter_readings` (`meter_readings_owner_policy`), `public.recharges` (`recharges_owner_policy`), `public.tariff_slabs` (`tariff_slabs_owner_policy`), `public.charge_items` (`charge_items_owner_policy`), `public.charge_allocations` (`charge_allocations_owner_policy`), `public.emergency_allocations` (`emergency_allocations_owner_policy`), `public.bill_results` (`bill_results_owner_policy`), `public.payments` (`payments_owner_policy`), `public.information_categories` (`information_categories_owner_policy`), `public.personal_information` (`personal_information_owner_policy`), `public.information_tags` (`information_tags_owner_policy`), `public.information_tag_relations` (`information_tag_relations_owner_policy`), `public.information_attachments` (`information_attachments_owner_policy`), `public.recycle_bin` (`recycle_bin_owner_policy`), `public.backup_records` (`backup_records_owner_policy`), `public.sync_metadata` (`sync_metadata_owner_policy`), `public.audit_logs` (`audit_logs_owner_policy` replaced in `005` by `audit_logs_select_owner`, `audit_logs_insert_owner`).
  - `002_phase4_meters_assignments.sql`: `public.submeter_assignments` (`submeter_assignments_owner_policy`).
  - `004_phase7_pim_enhancements.sql`: `public.information_versions` (`information_versions_owner_policy`).
  - `005_phase11_cloud_sync_rls_storage.sql`: `public.sync_history` (`sync_history_owner_policy`).
- **4 Inspected Storage Policies (`storage.objects` in `005`, buckets `dpdc-attachments`, `dpdc-backups`):**
  - `dpdc_private_storage_select`, `dpdc_private_storage_insert`, `dpdc_private_storage_update`, `dpdc_private_storage_delete`.
- **3 Inspected Functions & 2 Inspected Triggers (`001`, `005`):**
  - `public.set_updated_at()` (`001`), `public.prevent_locked_bill_mutation()` + `trg_immutable_bill_results` (`005`), `public.prevent_audit_log_mutation()` + `trg_immutable_audit_logs` (`005`).

---

## 2. Tier 2 — Specified Only (Planned `006`/`007` & Edge Functions — Not Yet Implemented)

| Object Type | Exact Planned Names & Signatures | Owner / `SECURITY DEFINER` / `search_path` | Grants & `private` Dependency |
| :--- | :--- | :--- | :--- |
| **`public` RLS Helpers** | `public.is_current_session_valid()`, `public.is_property_owner(UUID)`, `public.can_access_tenancy(UUID)`, `public.has_completed_password_setup()`, `public.is_authorized_manager(UUID, TEXT)`, `public.is_active_owner()` | `postgres`, `SECURITY DEFINER`, `SET search_path = ''` | `REVOKE ALL FROM PUBLIC; GRANT EXECUTE TO authenticated;` (reads `private.*` as `postgres`) |
| **`private` Tables** | `private.tenant_login_aliases`, `private.user_session_controls`, `private.auth_policy_config`, `private.credential_rotation_attempts`, `private.identity_replacement_sagas`, `private.identity_replacement_email_dispatches`, `private.identity_replacement_email_webhook_events`, `private.auth_policy_audit_logs` | `postgres` | `REVOKE ALL FROM PUBLIC, anon, authenticated;` (`service_role` / `postgres` only) |
| **`private` RPCs** | `private.find_auth_user_by_saga_correlation(TEXT, UUID, BIGINT)`, `private.execute_identity_rebind_saga(...)`, `private.mark_saga_recovery_required(...)`, `private.set_auth_policy_max_age(INTERVAL, TEXT)`, `private.verify_auth_policy_sync(...)`, `private.provision_tenant_records(...)`, `private.rotate_pending_tenant_credential(...)` | `postgres`, `SECURITY DEFINER`, `SET search_path = ''` | `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT USAGE ON SCHEMA private TO service_role; GRANT EXECUTE TO service_role;` |
| **Planned Triggers** | `on_auth_user_created`, `trg_validate_meter_hierarchy`, `trg_lock_bill_tenant_identity` | `postgres` (`SECURITY DEFINER`, `SET search_path = ''`) | Internal trigger execution only |
| **Planned Edge Functions** | `provision-tenant-account`, `recover-credential-rotation`, `complete-tenant-password-setup`, `rebind-replacement-identity`, `handle-email-webhook`, `verify-auth-policy-sync` | Backend (`service_role`) | Verify caller JWT first, then call `private.*` RPCs via `service_role` |
| **Planned Storage Policies (`006`/`007`)** | `dpdc_owner_vault_storage_select`, `_insert`, `_update`, `_delete` (`dpdc-attachments`, `dpdc-backups`); `dpdc_bill_pdfs_owner_select_insert`, `dpdc_bill_pdfs_tenant_select` (`dpdc-bill-pdfs`) | `supabase_storage_admin` / migration | Call `public.*` helpers only |

---

## 3. Tier 3 — Requires Live Supabase Verification (NOT PERFORMED)

- `postgres` `SELECT` privilege on `auth.users` (`find_auth_user_by_saga_correlation`) and `DELETE` privilege on `auth.sessions`.
- `auth.role()` and `SESSION_USER` under Supavisor transaction pooling.
