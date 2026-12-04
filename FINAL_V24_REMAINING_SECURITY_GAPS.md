# DPDC Bill Manager 2.0 — v2.4 Remaining Security Gaps & Pre-Implementation Readiness

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.4` (Documentation-Only Audit — Phase B1 NOT Started)

---

## 1. Issues Resolved in v2.4
1. **Method B Pending Activation:** Explicitly separated Authentication (both Method A and Method B allowed during `pending_activation` with verified Gmail) from Authorization (all Tenant business data blocked by `has_completed_password_setup()` until password setup succeeds).
2. **`updateUserById()` & Session Revocation Policy:** Corrected the false implication that `updateUserById()` returns a session; standardized on server-verified temporary password → `updateUserById` → `must_change_password = FALSE` → fresh `signInWithPassword` + `signOut({ scope: 'others' })`; defined recovery paths if `signOut` or network fails.
3. **`pgcrypto` Schema Validity:** Removed invalid `pgcrypto.digest` / `pgcrypto.encode` syntax; documented `pg_catalog.encode(<verified_schema>.digest(...), 'hex')` + mandatory pre-migration `pg_extension` check.
4. **v2.3 Change-List Contradiction:** Reconciled `FINAL_V23_AUTHENTICATION_WORKFLOW_CORRECTION.md` with Git commit `61e101d` and `V23_GITHUB_PUBLISHING_REPORT.md`.

---

## 2. Remaining Pre-Implementation Risks & Prerequisites
- **Not Implementation-Ready Until Executed:** Passing a documentation audit does **not** prove runtime or SQL behavior; all `006`/`007` SQL, Edge Functions, Dexie purge, and `T01`–`T27` tests remain **unimplemented and unverified at runtime**.
- **Pre-Migration `pgcrypto` Schema Check Required:** Must query `pg_extension` on the target Supabase instance before finalizing `006`.
- **Short-Lived JWT Window *(Mitigated in v2.5)*:** Per Supabase Auth docs, revoking refresh tokens (`scope: 'others'` / `'global'`) prevents token refresh immediately, while existing access JWTs remain valid until natural expiry. **v2.5 Resolution:** Mitigated by `public.is_current_session_valid()` (`auth.sessions` existence + `s.created_at >= private.user_session_controls.min_session_created_at`) in [FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md](FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md).
- **Git & Edge Function Secrets:** Initialize Git in `D:\All APK\DPDC` and configure `SUPABASE_SERVICE_ROLE_KEY` exclusively in Supabase Edge Runtime secrets before Phase B1/C.
