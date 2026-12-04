# DPDC Bill Manager 2.0 — v3.1 Remaining Security Gaps & Live Verification Gates

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Remaining Residual Risks & Phase B1 Verification Gates

1. **Supabase Auth `updateUserById()` External Fencing Limitation:**
   - Because GoTrue's `auth.admin.updateUserById()` lacks a conditional fencing token, a delayed worker's HTTP call cannot be cancelled at the Auth server after stale takeover. Mitigated by `rotation_pending = TRUE` fail-closed state, longer stale takeover cooldown (`>= 60s`), and CAS generation checks on RPC #2.
2. **Live Supabase Verification Required in Phase B1 (Not Provable from Docs Alone):**
   - Exact `auth.role()` / `pg_catalog.current_user` behavior inside `SECURITY DEFINER` governance functions when invoked via `service_role` vs migration runner.
   - Exact privilege grant behavior for `postgres`-owned `SECURITY DEFINER` deletion of `auth.sessions` rows on the target Supabase project.
3. **Unresolved `006`/`007` Policy Details Flagged in Inventory:**
   - `public.recharges` Tenant `SELECT` scope, `sync_metadata`/`sync_history` membership guard against orphans, and `dpdc_private_storage_update` explicit `WITH CHECK` expression must be finalized in `006`/`007` DDL before execution.
4. **Pre-`006` Classification Report Gate:**
   - Migration `006` must run its read-only classification audit and confirm zero ambiguous/conflicting accounts before backfilling `public.owner_memberships`.
5. **Pre-B1 Approval Gate:**
   - Specification-only test cases `T01`–`T130` have **not** been executed; Phase B1 remains **NOT APPROVED**.
