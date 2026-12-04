# DPDC Bill Manager 2.0 — v2.7 Remaining Security Gaps & Pre-Implementation Risks

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.7` (Documentation-Only Audit — Phase B1 NOT Started)

---

## 1. Issues Resolved in v2.7
1. **Fail-Closed `private.user_session_controls`:** Replaced fail-open `NOT EXISTS` with explicit `IF NOT FOUND OR v_min_created IS NULL THEN RETURN FALSE;`, plus `auth.users` insert trigger, `006` backfill, and atomic provisioning initialization.
2. **Fail-Closed `private.auth_policy_config`:** Added `is_verified`, `timebox_mode`, `inactivity_mode`, `config_version`, and `config_checksum` so missing or unverified config fails CLOSED rather than silently disabling timeout checks.
3. **Cross-Document Alignment:** Corrected `FINAL_V22_TENANT_ACCESS_AND_SESSION_ENFORCEMENT.md`, `FINAL_TENANT_ACCOUNT_PROVISIONING_AND_RECOVERY.md`, `FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md`, `FINAL_V26_SESSION_VALIDITY_CORRECTION.md`, and `FINAL_SECURITY_AND_RLS_SPECIFICATION.md` directly.

---

## 2. Remaining Unresolved Operational / Live-Environment Checks
1. **GoTrue Config Sync Automation:** Supabase GoTrue does not natively push Dashboard Auth timeout edits into Postgres; CI/deployment must sync `private.auth_policy_config` via Management API / `config.toml` and verify `config_checksum`.
2. **Live `auth.sessions` `SELECT` Privilege Check (Phase B2):** Confirm `postgres` migration role can `SELECT` from `auth.sessions` under `SET search_path = ''` (never granted to `anon`/`authenticated`).
3. **Live `pgcrypto` Schema Check (`pg_extension`) Before `006`.**
4. **Git Initialization in `D:\All APK\DPDC` & Edge Function `SUPABASE_SERVICE_ROLE_KEY` Secrets.**
5. **Runtime Execution of `T01`–`T62`:** Pending Phase B2/C.
