# DPDC Bill Manager 2.0 — v3.9 Auth Lookup RPC Final Security Specification

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` *(Extended by authoritative `v4.0/FINAL_V40_AUTH_LOOKUP_PRIVILEGE_AUDIT.md` adding `ALTER DEFAULT PRIVILEGES`, Supavisor pooling notes & scoped privilege plan — **SQL NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Exact-Match & Fail-Closed SQL Specification (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Planned for Phase B1)
CREATE OR REPLACE FUNCTION private.find_auth_user_by_saga_correlation(
  p_email TEXT,
  p_saga_id UUID,
  p_generation BIGINT
)
RETURNS TABLE (matched_auth_user_id UUID, match_count INTEGER)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_norm_email TEXT;
  v_count INTEGER := 0;
  v_user_id UUID;
BEGIN
  -- 1. Caller authorization (PostgREST service_role OR direct migration session)
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND SESSION_USER NOT IN ('postgres', 'supabase_admin')
  THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  -- 2. Strict input validation (fail closed)
  v_norm_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
  IF v_norm_email = '' OR p_saga_id IS NULL OR p_generation IS NULL OR p_generation < 1 THEN
    RETURN QUERY SELECT NULL::UUID, 0;
    RETURN;
  END IF;

  -- 3. Exact correlation count (email + server-only raw_app_meta_data)
  SELECT pg_catalog.count(*)::INTEGER
  INTO v_count
  FROM auth.users u
  WHERE pg_catalog.lower(pg_catalog.btrim(COALESCE(u.email, ''))) = v_norm_email
    AND (u.raw_app_meta_data ->> 'dpdc_saga_id') = p_saga_id::TEXT
    AND (u.raw_app_meta_data ->> 'dpdc_saga_gen') = p_generation::TEXT;

  -- 4. Mandatory fail-closed rule: return UUID ONLY when match_count = 1
  IF v_count = 1 THEN
    SELECT u.id INTO v_user_id
    FROM auth.users u
    WHERE pg_catalog.lower(pg_catalog.btrim(COALESCE(u.email, ''))) = v_norm_email
      AND (u.raw_app_meta_data ->> 'dpdc_saga_id') = p_saga_id::TEXT
      AND (u.raw_app_meta_data ->> 'dpdc_saga_gen') = p_generation::TEXT;

    RETURN QUERY SELECT v_user_id, 1;
  ELSE
    -- Both 0 matches and >1 matches MUST return NULL UUID (never pick an arbitrary row!)
    RETURN QUERY SELECT NULL::UUID, v_count;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.find_auth_user_by_saga_correlation(TEXT, UUID, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.find_auth_user_by_saga_correlation(TEXT, UUID, BIGINT) TO service_role;
```

---

## 2. Behavior & Privilege Matrix

| Condition / Role | Exact Behavior / Grant |
| :--- | :--- |
| **Zero matching rows** | Returns `(NULL, 0)` — safe for first `createUser()` under `FOR UPDATE`. |
| **Exactly one matching row** | Returns `(v_user_id, 1)` — Saga binds `new_auth_user_id = v_user_id`. |
| **More than one matching row (`> 1`)** | Returns `(NULL, v_count)` — Saga halts into `permanently_failed` (never selects `LIMIT 1`). |
| **Invalid email / `NULL` `p_saga_id` / `p_generation < 1`** | Returns `(NULL, 0)` without querying `auth.users` or leaking errors. |
| **Auth metadata mismatch** | Excluded by `raw_app_meta_data` predicate -> returns `(NULL, 0)`. |
| **DB permission failure** | `postgres` read privilege on `auth.users` **requires live target-project verification in Phase B1**; error surfaces as `503` keeping Saga in `recovery_required`. |
| **`PUBLIC`, `anon`, `authenticated`** | `REVOKE ALL` on schema `private` and function; zero `USAGE` on `private` or `auth`; zero user enumeration. |
| **`service_role` (Edge Function)** | `GRANT USAGE ON SCHEMA private TO service_role;` + `GRANT EXECUTE ... TO service_role;` (`auth.role() = 'service_role'`). |
| **Direct SQL (`postgres` / `supabase_admin`)** | Permitted via `SESSION_USER IN ('postgres', 'supabase_admin')` even when `auth.role() IS NULL`. |
