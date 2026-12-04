# DPDC Bill Manager 2.0 — v3.3 Remaining Security Gaps & Unresolved Items

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.3` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Unresolved Issues & Phase B1 Verification Gates

1. **Provider-Layer GoTrue Late-Write Limitation (Cannot Be Eliminated in App/SQL):**
   - Because Supabase GoTrue has no conditional password-update API, no remote cancellation, and no maximum execution lifetime guarantee, no elapsed-time wait (including 120s) can prove an earlier `auth_result_unknown` request has terminated.
2. **`public.audit_logs.user_id` Nullability in `001` vs System Governance Events:**
   - Inspected `001_initial_schema.sql` defines `audit_logs.user_id UUID REFERENCES public.users(id)` — must be verified in `006` whether `user_id` is nullable or whether system governance events use a dedicated nullable/system column.
3. **Live Supabase Verification Required in Approved Phase B1:**
   - Exact `auth.role()` and `SESSION_USER` values inside `SECURITY DEFINER` RPCs for `service_role` Edge Functions vs Supabase CLI/SQL Editor migrations.
   - Exact `postgres`-owned `SECURITY DEFINER` delete permissions on `auth.sessions`.
4. **Pre-`006` Read-Only Classification & Exception Sign-Off:**
   - Must be run in Phase B1 before `006` backfill; any `PIM_WITHOUT_OWNED_PROPERTY`, `DUPLICATE_OR_CONFLICT`, or `AMBIGUOUS_LEGACY` rows require explicit Owner resolution.
5. **Implementation & Test Execution Gate:**
   - All `006`/`007` DDL and all specification-only tests `T01`–`T163` remain **unimplemented and unexecuted** until Owner approves Phase B1.
