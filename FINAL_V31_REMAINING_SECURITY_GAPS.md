# DPDC Bill Manager 2.0 — v3.1 Remaining Security Gaps & Live Verification Gates

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Remaining Residual Risks & Phase B1 Verification Gates

1. **Supabase Auth `updateUserById()` External Fencing Limitation:**
   - Because GoTrue's `auth.admin.updateUserById()` lacks conditional preconditions, remote cancellation, and execution-lifetime guarantees, no elapsed-time cooldown can prove a delayed call terminated (`FINAL_V33_EXTERNAL_AUTH_RECOVERY_SAFETY_CORRECTION.md`). Mitigated by persistent `rotation_pending = TRUE` on `auth_result_unknown` / `recovery_required`, CAS generation checks on RPC #2, and `must_change_password = TRUE` server-side gating (`FINAL_V34_POST_RECOVERY_ACCOUNT_PROTECTION_MATRIX.md`).
2. **Live Supabase Verification Required in Phase B1 (Not Provable from Docs Alone):**
   - Exact `auth.role()` / `SESSION_USER` behavior inside `SECURITY DEFINER` governance functions when invoked via `service_role` vs migration runner.
   - Exact privilege grant behavior for `postgres`-owned `SECURITY DEFINER` deletion of `auth.sessions` rows on the target Supabase project.
3. **Unresolved `006`/`007` Policy Details Flagged in Inventory:**
   - `public.recharges` Tenant `SELECT` scope, `sync_metadata`/`sync_history` membership guard against orphans, and `dpdc_private_storage_update` explicit `WITH CHECK` expression must be finalized in `006`/`007` DDL before execution.
4. **Pre-`006` Classification Report Gate:**
   - Migration `006` must run its read-only classification audit and confirm zero ambiguous/conflicting accounts before backfilling `public.owner_memberships`.
5. **Pre-B1 Approval Gate:**
   - Specification-only test cases `T01`–`T130` have **not** been executed; Phase B1 remains **NOT APPROVED**.
