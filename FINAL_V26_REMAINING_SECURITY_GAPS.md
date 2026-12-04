# DPDC Bill Manager 2.0 — v2.6 Remaining Security Gaps & Pre-Implementation Risks

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.6` (Documentation-Only Audit — Phase B1 NOT Started)

---

## 1. Issues Resolved in v2.6
1. **PostgreSQL `NULLIF` Syntax:** Replaced invalid `pg_catalog.nullif(...)` with valid built-in `NULLIF(auth.jwt() ->> 'session_id', '')::UUID`.
2. **Inactivity & Timebox Timeout Enforcement:** Documented honest GoTrue limitation (GoTrue settings are not natively readable from Postgres), added `private.auth_policy_config` mirror + `COALESCE(s.refreshed_at, s.created_at)` check in `is_current_session_valid()`, and expanded tests to `T37`–`T46`.

---

## 2. Remaining Unresolved / Live-Environment Checks
1. **Live `auth.sessions` `SELECT` Privilege Check (Phase B2):** Confirm `postgres` migration role can `SELECT` from `auth.sessions` under `SET search_path = ''`.
2. **Manual/CI Parity of `private.auth_policy_config`:** Because GoTrue does not sync Dashboard Auth settings into Postgres automatically, the Owner/deployment script must keep `private.auth_policy_config` (`max_session_lifetime`, `inactivity_timeout`) matched to the project's Supabase Dashboard Auth settings (or `NULL` if unconfigured).
3. **Target `pgcrypto` Schema Check (Phase B1):** Verify `pgcrypto` schema via `pg_extension` before `006`.
4. **Git Initialization & Edge Function Secrets:** Initialize Git in `D:\All APK\DPDC` and configure `SUPABASE_SERVICE_ROLE_KEY` in Edge Runtime secrets only.
5. **Runtime Verification (`T01`–`T46`):** Pending Phase B2/C execution.
