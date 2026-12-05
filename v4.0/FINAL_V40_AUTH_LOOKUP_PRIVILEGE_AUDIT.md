# DPDC Bill Manager 2.0 — v4.0 Auth Lookup RPC Complete Privilege Audit

**Document Version:** `4.0` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Security Boundary & Scoped Privilege Plan

Auditing `private.find_auth_user_by_saga_correlation(p_email TEXT, p_saga_id UUID, p_generation BIGINT)`:

| Control | Specification & Impact Assessment |
| :--- | :--- |
| **Owner & `SECURITY DEFINER`** | Owned by `postgres`; `LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''`. |
| **Schema-Qualified Objects** | `auth.users`, `pg_catalog.lower`, `pg_catalog.btrim`, `pg_catalog.count`. |
| **Function Grants & Revocations** | `REVOKE ALL ON FUNCTION private.find_auth_user_by_saga_correlation(TEXT, UUID, BIGINT) FROM PUBLIC, anon, authenticated;` `GRANT EXECUTE ON FUNCTION ... TO service_role;` |
| **Private Schema `USAGE`** | `REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated; GRANT USAGE ON SCHEMA private TO service_role;` (Zero impact on `public` schema or PostgREST client APIs). |
| **`auth` Schema & `auth.users`** | **Do NOT blindly revoke `USAGE` on `auth` or `public`!** Supabase Auth (`supabase_auth_admin`, `authenticator`) and `auth.uid()`/`auth.role()` depend on standard `auth` schema grants. `postgres` read privilege on `auth.users` inside `SECURITY DEFINER` **requires live Phase B1 target-project verification**. |
| **`ALTER DEFAULT PRIVILEGES` Audit** | In `006`, explicitly set `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA private REVOKE ALL ON FUNCTIONS FROM PUBLIC;` so future functions in `private` never inherit default `PUBLIC` `EXECUTE` grants. |
| **Caller Verification & Supavisor Pooling** | Under Supabase PostgREST / Supavisor transaction pooling, `auth.role()` reads `request.jwt.claims` set per-transaction (`'service_role'`), whereas direct DBA migrations use `SESSION_USER IN ('postgres', 'supabase_admin')`. Guard: `IF COALESCE(auth.role(), '') <> 'service_role' AND SESSION_USER NOT IN ('postgres', 'supabase_admin') THEN RAISE EXCEPTION 'forbidden'; END IF;` |
| **Fail-Closed & No Enumeration** | Returns `matched_auth_user_id` **only** when `match_count = 1` (`0` or `> 1` returns `NULL`). Never exposed to `anon`/`authenticated`; zero public username-to-email lookup. |
