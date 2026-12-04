# DPDC Bill Manager 2.0 — v3.4 SQL Governance Compatibility Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.4` (Documentation-Only SQL Audit — **NOT Executed**; Phase B1 NOT Approved)

---

## 1. Compatibility Gap Found in `FINAL_V33_POSTGRESQL_GOVERNANCE_SQL_SYNTAX_AUDIT.md`

Inspected `database/migrations/001_initial_schema.sql` (lines 328–337) defines `public.audit_logs` as:
- `user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE`
- `action TEXT NOT NULL`
- `entity_type TEXT NOT NULL`
- `entity_id UUID`
- `details_json JSONB NOT NULL DEFAULT '{}'::JSONB`

The v3.3 SQL example wrote `INSERT INTO public.audit_logs (user_id, action, details) VALUES (NULL, ...)` — which had three schema mismatches against `001`:
1. `user_id` is `NOT NULL` in `001` (cannot insert `NULL` without `006` altering it),
2. `entity_type` is `NOT NULL` in `001` (was omitted),
3. the JSONB column is `details_json`, not `details`.

---

## 2. Corrected Governance Audit-Log Design (Specification-Only)

- **Recommended `006` Design:** Create a dedicated immutable governance audit table `private.auth_policy_audit_logs` (`REVOKE ALL FROM PUBLIC, anon, authenticated`) **OR** alter `public.audit_logs` in `006` (`ALTER TABLE public.audit_logs ALTER COLUMN user_id DROP NOT NULL;`) and always supply `entity_type = 'auth_policy_config'` and `details_json`.
- **Corrected SQL Grammar & Grants (Unchanged from v3.3):**
  - Unqualified SQL constructs: `COALESCE(auth.role(), '')`, `CURRENT_USER`, `SESSION_USER`.
  - Schema-qualified calls: `pg_catalog.now()`, `pg_catalog.jsonb_build_object(...)`, `auth.role()`.
  - `SECURITY DEFINER SET search_path = ''`, owned by `postgres`.
  - `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION ... TO service_role;`
  - Caller authorization: `COALESCE(auth.role(), '') = 'service_role' OR SESSION_USER IN ('postgres', 'supabase_admin')`.
