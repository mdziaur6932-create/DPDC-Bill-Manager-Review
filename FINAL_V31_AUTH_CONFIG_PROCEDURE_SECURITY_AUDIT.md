# DPDC Bill Manager 2.0 — v3.1 Auth Configuration Procedure Security Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Required SQL Security Controls for Governance Procedures

Auditing `private.set_auth_policy_max_age(...)` and `private.verify_auth_policy_sync(...)` proposed in v3.0:

| Control | Required Implementation Standard |
| :--- | :--- |
| **`SECURITY DEFINER` Ownership** | Owned by privileged migration role (`postgres`), never by an application role. |
| **Empty `search_path`** | `SET search_path = ''` mandatory on every `SECURITY DEFINER` function. |
| **Schema-Qualified References** | Regular functions/objects explicitly qualified (`private.auth_policy_config`, `public.audit_logs`, `pg_catalog.now()`, `auth.role()`); SQL keywords `COALESCE`, `CURRENT_USER`, `SESSION_USER` remain unqualified (`FINAL_V33_POSTGRESQL_GOVERNANCE_SQL_SYNTAX_AUDIT.md`). |
| **Exact `EXECUTE` Grants & Revocations** | `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION ... TO service_role;` |
| **Explicit Caller Authorization** | Inside function body, verify trusted execution context (`COALESCE(auth.role(), '') = 'service_role'` OR `SESSION_USER IN ('postgres', 'supabase_admin')` — **never** `CURRENT_USER = 'postgres'`, which inside `SECURITY DEFINER` identifies the function owner, not the caller; see `FINAL_V32_AUTH_GOVERNANCE_IDENTITY_AND_AUDIT.md`); otherwise `RAISE EXCEPTION 'forbidden'`. |
| **Anti-Spoofing (`p_actor`)** | **Never** accept an arbitrary caller-supplied `p_actor UUID` as authoritative identity in `public.audit_logs`. Record verified `execution_role = COALESCE(auth.role(), SESSION_USER::TEXT)` + `SESSION_USER::TEXT`. |
| **Audit-Log Integrity** | Insert immutable `public.audit_logs` record (`security.auth_policy_max_age_updated`, `security.auth_config_verified`, `security.auth_config_drift_detected`) inside the **same** transaction as the config update. |
| **Config Versioning & Stale Reconciliation** | Add `config_version BIGINT NOT NULL DEFAULT 1` incremented on each parity/policy update; drift sets `is_verified = FALSE` immediately regardless of `max_verification_age`. |
| **Transaction Rollback Behavior** | If `CHECK (max_verification_age >= INTERVAL '5 minutes' AND max_verification_age <= INTERVAL '24 hours')` fails or `audit_logs` insert fails, the entire transaction rolls back cleanly with zero partial state. |

---

## 2. Proven by Documentation vs Requires Live Supabase Verification

| Item | Status |
| :--- | :--- |
| `SET search_path = ''`, schema qualification, `CHECK` bounds, rollback atomicity | **Proven by PostgreSQL DDL specification** |
| Exact `auth.role()` value when called via `service_role` vs direct `psql`/migration runner (`postgres`) | **Requires Live Supabase Verification** in Phase B1 |
| Exact `supabase_auth_admin` / `auth.sessions` delete privilege for `postgres`-owned `SECURITY DEFINER` function on target Supabase project | **Requires Live Supabase Verification** in Phase B1 |
