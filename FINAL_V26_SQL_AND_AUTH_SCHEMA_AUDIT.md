# DPDC Bill Manager 2.0 — v2.6 SQL & Auth Schema Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.6` (Documentation-Only SQL Audit)

---

## 1. PostgreSQL `NULLIF` Syntax Correction

- **v2.5 Error:** `pg_catalog.nullif(auth.jwt() ->> 'session_id', '')::UUID`
  - `NULLIF` is a PostgreSQL SQL parser keyword/conditional expression (like `COALESCE` and `CASE`), **not** a callable function in `pg_catalog`. Prefixing `pg_catalog.nullif(...)` fails SQL compilation.
- **v2.6 Valid PostgreSQL Syntax:**
  - `NULLIF(auth.jwt() ->> 'session_id', '')::UUID`
  - Works safely inside `SET search_path = ''` functions because `NULLIF` is a built-in SQL grammar construct, not a schema-resolved function.

---

## 2. `auth.sessions` Schema & RLS Performance Audit

- **Verified Columns Used:** `id` (UUID PK), `user_id` (UUID), `created_at` (`TIMESTAMPTZ`), `not_after` (`TIMESTAMPTZ`, nullable), `refreshed_at` (`TIMESTAMPTZ`, nullable). No `active` or `revoked_at` column is assumed.
- **Performance:** Lookup on `auth.sessions(id)` and `private.user_session_controls(auth_user_id)` are O(1) primary-key lookups; `private.auth_policy_config` is a 1-row singleton table.
- **Minimum Privileges:** `anon` and `authenticated` have zero direct `SELECT` on `auth.sessions`, `private.user_session_controls`, or `private.auth_policy_config`. Only `SECURITY DEFINER` helpers owned by `postgres` read them (target-instance `SELECT` on `auth.sessions` remains a Phase B2 live check).
