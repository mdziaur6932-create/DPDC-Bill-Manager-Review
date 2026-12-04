# DPDC Bill Manager 2.0 — v2.8 PostgreSQL SQL Syntax & Grammar Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.8` (Documentation-Only SQL Audit — Not Compiled Against Live PostgreSQL Yet)

---

## 1. SQL Grammar Constructs vs Callable Functions

Under `SET search_path = ''`, PostgreSQL requires schema-qualification for **callable functions** (`pg_catalog.now()`, `extensions.digest(...)`), **not** for **SQL parser grammar constructs** (`COALESCE`, `NULLIF`, `CASE`, `GREATEST`, `LEAST`, `EXISTS`, `IN`, `ANY`, `ALL`, `CURRENT_TIMESTAMP`, `CURRENT_USER`). Prefixing grammar keywords with `pg_catalog.` causes a PostgreSQL syntax error.

---

## 2. SQL Syntax Audit Table

| Original Expression | Validity | Corrected Expression | Reason | Affected Document / Function |
| :--- | :---: | :--- | :--- | :--- |
| `pg_catalog.coalesce(s.refreshed_at, s.created_at)` | **INVALID** | `COALESCE(s.refreshed_at, s.created_at)` | `COALESCE` is a SQL conditional grammar expression, not a `pg_catalog` function. | `FINAL_V27_AUTH_POLICY_CONFIG_SYNC_AND_VALIDATION.md` (`is_current_session_valid()`) |
| `pg_catalog.nullif(auth.jwt() ->> 'session_id', '')::UUID` | **INVALID** *(Fixed in v2.6)* | `NULLIF(auth.jwt() ->> 'session_id', '')::UUID` | `NULLIF` is a SQL conditional grammar expression, not a `pg_catalog` function. | `FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md` (`is_current_session_valid()`) |
| `CASE ... END` | **VALID** | `CASE ... END` | SQL grammar keyword; must never be schema-qualified. | `DATA_MIGRATION_PLAN.md`, `FINAL_*` |
| `CURRENT_TIMESTAMP` / `CURRENT_USER` | **VALID** | `CURRENT_TIMESTAMP` / `CURRENT_USER` (or `pg_catalog.now()`) | SQL niladic grammar keywords; `pg_catalog.now()` is a valid callable function. | `FINAL_*` |
| `EXISTS (...)`, `IN (...)`, `ANY (...)`, `ALL (...)` | **VALID** | `EXISTS (...)`, `IN (...)`, `ANY (...)`, `ALL (...)` | SQL subquery/array grammar constructs; must never be schema-qualified. | `FINAL_SECURITY_AND_RLS_SPECIFICATION.md` |
| `GREATEST(0, ...)` | **VALID** | `GREATEST(0, ...)` | SQL parser conditional expression (like `COALESCE`/`NULLIF`). | `FINAL_PAYMENT_AND_INVITATION_SECURITY.md` |
| `pg_catalog.now()`, `pg_catalog.lower(...)`, `pg_catalog.trim(...)`, `pg_catalog.encode(...)`, `pg_catalog.jsonb_typeof(...)` | **VALID** | `pg_catalog.now()`, `pg_catalog.lower(...)`, etc. | Real callable functions in `pg_catalog` (safe under `SET search_path = ''`). | All `SECURITY DEFINER` helpers |
| `extensions.digest(...)` | **VALID (Verify `pg_extension`)** | `extensions.digest(...)` | Extension function; verify installed schema via `pg_catalog.pg_extension` before `006`. | `accept_tenant_invitation()` |

> **Note:** Compilation against live PostgreSQL 15+ is **not claimed** here and remains a mandatory Phase B1/B2 verification step (`T64`).
