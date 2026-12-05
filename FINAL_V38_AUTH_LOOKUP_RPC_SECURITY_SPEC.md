# DPDC Bill Manager 2.0 — v3.8 `SECURITY DEFINER` Auth Lookup RPC Security Spec

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.8` (Documentation-Only Specification — **NOT Executed**; Phase B1 NOT Approved)

---

## 1. Security Specification for `private.find_auth_user_by_saga_correlation()`

| Control | Specification |
| :--- | :--- |
| **Schema & Name** | `private.find_auth_user_by_saga_correlation(p_email TEXT, p_saga_id UUID, p_generation BIGINT)` |
| **Owner & Privilege** | Owned by `postgres`; `LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''`. *(Live read privilege on `auth.users` must be verified on target Supabase project in Phase B1.)* |
| **Object Qualification** | All references schema-qualified: `auth.users`, `pg_catalog.lower`, `pg_catalog.btrim`, `pg_catalog.count`. |
| **Exact Grants** | `REVOKE ALL ON FUNCTION private.find_auth_user_by_saga_correlation(TEXT, UUID, BIGINT) FROM PUBLIC, anon, authenticated;` `GRANT USAGE ON SCHEMA private TO service_role;` `GRANT EXECUTE ON FUNCTION private.find_auth_user_by_saga_correlation(TEXT, UUID, BIGINT) TO service_role;` |
| **Caller Guard** | `IF COALESCE(auth.role(), '') <> 'service_role' AND SESSION_USER NOT IN ('postgres', 'supabase_admin') THEN RAISE EXCEPTION 'forbidden'; END IF;` |
| **Input Validation** | Rejects `NULL` / blank `p_email`, `NULL` `p_saga_id`, or `p_generation IS NULL OR p_generation < 1`. |
| **Exact Correlation Match** | Matches `pg_catalog.lower(pg_catalog.btrim(u.email)) = pg_catalog.lower(pg_catalog.btrim(p_email))` AND `(u.raw_app_meta_data ->> 'dpdc_saga_id') = p_saga_id::TEXT` AND `(u.raw_app_meta_data ->> 'dpdc_saga_gen') = p_generation::TEXT`. |
| **Restricted Return Fields (`v3.9` Hardened)** | Returns **only** `TABLE (matched_auth_user_id UUID, match_count INTEGER)` — returns `matched_auth_user_id` **only when `match_count = 1`** (`0` or `> 1` returns `NULL`; `FINAL_V39_AUTH_LOOKUP_RPC_FINAL_SECURITY_SPEC.md`). |
| **No User Enumeration / Safe Errors** | Never callable by `anon` or `authenticated`; returns `(NULL, 0)` on zero match, never exposes raw `auth.users` rows. |
