# DPDC Bill Manager 2.0 — v3.2 Auth Governance Identity & Audit Semantics

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.2` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Correction of v3.1 `current_user` Assumption

In PostgreSQL, inside a `SECURITY DEFINER` function, **`CURRENT_USER` returns the function's owner** (e.g., `postgres`), **NOT** the original caller! Checking `CURRENT_USER = 'postgres'` inside a `SECURITY DEFINER` function therefore proves nothing about who invoked the function. *(SQL note: `COALESCE`, `CURRENT_USER`, and `SESSION_USER` are SQL keywords, not `pg_catalog.*` functions — see `FINAL_V33_POSTGRESQL_GOVERNANCE_SQL_SYNTAX_AUDIT.md`.)*

### Exact PostgreSQL & Supabase Role Semantics

| Identifier | Meaning Inside `SECURITY DEFINER` Function | Safe as Caller Auth Proof? |
| :--- | :--- | :---: |
| `CURRENT_USER` | Effective execution role (the **function owner**, e.g., `postgres`). | **NO** |
| `SESSION_USER` | Underlying database connection role (e.g., `authenticator` for PostgREST, `postgres` for direct migration runner). | **Partial** (must combine with `auth.role()` for PostgREST) |
| `auth.role()` | PostgREST JWT `role` claim (`'anon'`, `'authenticated'`, `'service_role'`, or `NULL` in direct `psql`). | **Yes for PostgREST**, `NULL` in direct migrations |
| Function Owner | Role that owns the `SECURITY DEFINER` function (`postgres`). | **NO** |
| `service_role` | Trusted backend JWT role used by Supabase Edge Functions. | **Yes** (`auth.role() = 'service_role'`) |
| Migration Runner | Direct DBA / migration connection (`session_user IN ('postgres', 'supabase_admin')` with `auth.role() IS NULL`). | **Yes** |
| Human Operator | Individual admin/developer triggering a script or Edge Function. | **Not natively visible to PostgreSQL** unless passed via verified Edge Function JWT/claim |

---

## 3. Separate Safe Execution Paths

1. **Path A — Supabase Edge Function (`service_role`):**
   - `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated;`
   - `GRANT EXECUTE ON FUNCTION ... TO service_role;`
   - Inside function body: `IF COALESCE(auth.role(), '') <> 'service_role' AND SESSION_USER NOT IN ('postgres', 'supabase_admin') THEN RAISE EXCEPTION 'forbidden'; END IF;`
2. **Path B — Privileged Migration / DBA Execution:**
   - Direct `psql` / Supabase migration runner executes as `SESSION_USER IN ('postgres', 'supabase_admin')` where `auth.role()` is `NULL`.
3. **Path C — Authenticated Application Clients (`authenticated` / `anon`):**
   - **Zero `EXECUTE` grant** on `private.set_auth_policy_max_age()` or `private.verify_auth_policy_sync()`, and **zero** access to `private.auth_policy_config` (`REVOKE ALL`). Application clients can **never** modify Auth policy config.

---

## 4. Honest Audit Attribution & Security Controls

- **Honest Attribution Limitation:** PostgreSQL can reliably record **only the verified database/service execution context** (`execution_role = COALESCE(auth.role(), SESSION_USER::TEXT)` and `session_user = SESSION_USER::TEXT`), **not** an unverified human operator identity. If an Edge Function has an authenticated admin context, it may pass a non-authoritative `operator_context TEXT` label, but `public.audit_logs` must never treat caller-supplied `p_actor` as authoritative.
- **Preserved Controls:** `SECURITY DEFINER`, `SET search_path = ''`, 100% schema-qualified references, `REVOKE ALL FROM PUBLIC, anon, authenticated`, immutable `audit_logs` (`trg_immutable_audit_logs`), `config_version BIGINT`, and full transaction rollback on `CHECK` failure.
