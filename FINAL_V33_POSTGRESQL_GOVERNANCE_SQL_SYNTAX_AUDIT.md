# DPDC Bill Manager 2.0 — v3.3 PostgreSQL Governance SQL Syntax Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.3` (Documentation-Only SQL Audit — **NOT Executed**; Phase B1 NOT Approved)

---

## 1. Critical PostgreSQL Grammar Corrections

In `FINAL_V31_AUTH_CONFIG_PROCEDURE_SECURITY_AUDIT.md` and `FINAL_V32_AUTH_GOVERNANCE_IDENTITY_AND_AUDIT.md`, several examples wrote `pg_catalog.coalesce(...)`, `pg_catalog.current_user`, and `pg_catalog.session_user`.

**Why that is invalid in PostgreSQL:**
- In PostgreSQL's SQL grammar, **`COALESCE`**, **`CURRENT_USER`**, and **`SESSION_USER`** are **SQL-standard special syntax constructs (keywords)**, **NOT** schema-qualifiable functions in `pg_catalog`.
- Attempting to write `pg_catalog.current_user`, `pg_catalog.session_user`, or `pg_catalog.coalesce(...)` fails PostgreSQL parsing.
- Under `SET search_path = ''`, unqualified `COALESCE(...)`, `CURRENT_USER`, and `SESSION_USER` remain 100% valid and safe because they are built-in SQL grammar keywords, whereas regular functions (`pg_catalog.now()`, `pg_catalog.lower()`, `auth.role()`) **must** be schema-qualified.

---

## 2. Corrected Governance SQL Example (Documentation-Only — Not Executed)

```sql
-- SPECIFICATION-ONLY EXAMPLE (DO NOT APPLY UNTIL PHASE B1)
CREATE OR REPLACE FUNCTION private.set_auth_policy_max_age(
  p_new_age INTERVAL,
  p_operator_note TEXT DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exec_role TEXT;
  v_new_version BIGINT;
BEGIN
  -- 1. Explicit caller authorization (NEVER check CURRENT_USER = 'postgres')
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND SESSION_USER NOT IN ('postgres', 'supabase_admin')
  THEN
    RAISE EXCEPTION 'forbidden: service_role or privileged migration session required';
  END IF;

  -- 2. Trusted server-side execution identity (never caller-spoofed p_actor)
  v_exec_role := COALESCE(auth.role(), SESSION_USER::TEXT);

  -- 3. Update protected config (CHECK constraint enforces 5 minutes .. 24 hours)
  UPDATE private.auth_policy_config
  SET max_verification_age = p_new_age,
      config_version = config_version + 1,
      updated_at = pg_catalog.now()
  WHERE id = TRUE
  RETURNING config_version INTO v_new_version;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'auth_policy_config row missing';
  END IF;

  -- 4. Immutable governance audit log in same transaction (v3.4 corrected: dedicated private.auth_policy_audit_logs or 006 nullable user_id + entity_type + details_json; see FINAL_V34_SQL_GOVERNANCE_COMPATIBILITY_CORRECTION.md)
  INSERT INTO private.auth_policy_audit_logs (action, entity_type, details_json)
  VALUES (
    'security.auth_policy_max_age_updated',
    'auth_policy_config',
    pg_catalog.jsonb_build_object(
      'execution_role', v_exec_role,
      'session_user', SESSION_USER::TEXT,
      'config_version', v_new_version,
      'new_max_age', p_new_age::TEXT,
      'operator_note', p_operator_note
    )
  );

  RETURN v_new_version;
END;
$$;

REVOKE ALL ON FUNCTION private.set_auth_policy_max_age(INTERVAL, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.set_auth_policy_max_age(INTERVAL, TEXT) TO service_role;
```

---

## 3. Verified by PostgreSQL Docs vs Requires Live Supabase Verification

| Item | Verification Status |
| :--- | :--- |
| `COALESCE(...)`, `CURRENT_USER`, `SESSION_USER` as unqualified SQL keywords under `SET search_path = ''` | **Verified against PostgreSQL SQL documentation** |
| `SECURITY DEFINER`, `REVOKE ALL`, `GRANT EXECUTE TO service_role`, schema qualification of `pg_catalog.now()` & `pg_catalog.jsonb_build_object()` | **Verified against PostgreSQL SQL documentation** |
| Exact `auth.role()` & `SESSION_USER` values under Supabase PostgREST `service_role` vs Supabase SQL Editor / CLI migration runner | **Requires Live Supabase Verification** in Phase B1 |
| Whether `public.audit_logs.user_id` allows `NULL` for system governance events (or requires system actor adjustment in `006`) | **Requires `006` Schema Verification** (in `001`, `audit_logs.user_id` is `NOT NULL` — must be addressed in `006`!) |
