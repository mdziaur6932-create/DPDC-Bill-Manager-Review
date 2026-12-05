# DPDC Bill Manager 2.0 — v4.1 Private Schema Permission & RLS Dependency Audit

**Document Version:** `4.1` *(Extended with full object/owner/grant/`search_path` inventory in authoritative `v4.2/FINAL_V42_PRIVATE_SCHEMA_DEPENDENCY_INVENTORY.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Dependency Inventory & Least-Privilege Verification

| Component | Schema & Owner | Called Directly by `authenticated`? | Requires `USAGE ON SCHEMA private` for `authenticated`? | Exact Least-Privilege Grant |
| :--- | :--- | :---: | :---: | :--- |
| `public.is_current_session_valid()` | `public`, `postgres` `SECURITY DEFINER`, `SET search_path = ''` | **Yes** (via RLS/Storage) | **No** (executes as owner `postgres` to read `private.user_session_controls` & `private.auth_policy_config`) | `GRANT EXECUTE ... TO authenticated;` |
| `public.is_property_owner()`, `can_access_tenancy()`, `has_completed_password_setup()`, `is_authorized_manager()`, `is_active_owner()` | `public`, `postgres` `SECURITY DEFINER` | **Yes** (via RLS/Storage) | **No** (all live in `public`, call `public.is_current_session_valid()`) | `GRANT EXECUTE ... TO authenticated;` |
| `private.tenant_login_aliases`, `user_session_controls`, `auth_policy_config`, `identity_replacement_sagas`, `identity_replacement_email_dispatches` | `private` | **No** | **No** | `REVOKE ALL FROM PUBLIC, anon, authenticated;` (`service_role` / `postgres` only) |
| `private.find_auth_user_by_saga_correlation()`, `execute_identity_rebind_saga()`, `mark_saga_recovery_required()`, `set_auth_policy_max_age()` | `private`, `postgres` `SECURITY DEFINER` | **No** (Edge Function `service_role` / DBA only) | **No** | `GRANT USAGE ON SCHEMA private TO service_role; GRANT EXECUTE ... TO service_role;` |
| Table RLS Policies (`006`/`007`) & Storage Policies (`dpdc-bill-pdfs`, `dpdc-attachments`, `dpdc-backups`) | `public` / `storage` | Evaluated per query | **No** (call `public.*` helpers only, **never** `private.*` directly) | Standard `authenticated` on `public` & `storage` |
| Triggers (`on_auth_user_created`, `trg_immutable_*`, `trg_lock_bill_tenant_identity`) | `public` / `auth` | Triggered internally | **No** | Trigger functions run as `SECURITY DEFINER` / table owner |
| Edge Functions (`provision-tenant-account`, `recover-credential-rotation`, etc.) | Backend (`service_role`) | **No** (Edge Function uses `service_role` after verifying user JWT) | **No** | `service_role` has `USAGE ON SCHEMA private` |

**Conclusion:** `REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated; GRANT USAGE ON SCHEMA private TO service_role;` is **100% safe** — it does **not** break Owner, Tenant, PIM, or Storage RLS, because zero RLS/Storage policies call `private.*` directly.
