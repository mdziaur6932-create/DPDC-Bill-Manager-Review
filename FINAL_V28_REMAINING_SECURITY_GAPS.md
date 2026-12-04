# DPDC Bill Manager 2.0 — v2.8 Remaining Security Gaps & Pre-Implementation Risks

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.8` (Documentation-Only Audit — Phase B1 NOT Started)

---

## 1. Issues Resolved in v2.8
1. **PostgreSQL `COALESCE` Syntax:** Fixed `pg_catalog.coalesce(...)` → `COALESCE(...)` and audited all SQL grammar constructs (`NULLIF`, `CASE`, `EXISTS`, `IN`, `ANY`, `ALL`, `GREATEST`, `CURRENT_TIMESTAMP`, `CURRENT_USER`).
2. **Auth Provisioning Atomicity:** Replaced implicit single-transaction assumption with explicit cross-service compensating recovery (`auth.admin.deleteUser` on DB failure, orphaned-user zero-RLS guarantee, idempotent retry, and canonical existing-user linking).
3. **`auth_policy_config` Parity & Drift Detection:** Grounded sync in official Supabase Management API `GET /v1/projects/{ref}/config/auth` (`sessions_timebox`, `sessions_inactivity_timeout`), added 7-step unverify-before-change procedure, and scheduled drift reconciliation.

---

## 2. Remaining Unresolved Checks (Pending Authorized Live Execution)
1. **Live PostgreSQL Compilation (`T64`) & `auth.sessions` Privilege Check:** Must be tested on the actual target Supabase PostgreSQL instance in Phase B1/B2.
2. **Supabase Management API Access Token for CI Sync:** CI/reconciliation job requires a scoped Supabase Management API token (never stored in client/app `.env`) to call `GET /v1/projects/{ref}/config/auth`.
3. **Live `pgcrypto` Schema Check (`pg_extension`) before `006`.**
4. **Git Initialization in `D:\All APK\DPDC` & Edge Function Secrets (`SUPABASE_SERVICE_ROLE_KEY`).**
5. **Runtime Execution of `T01`–`T78`:** All 78 security tests are specification-only until implemented and executed in Phases B2–C.
