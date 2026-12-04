# DPDC Bill Manager 2.0 — v3.2 Remaining Security Gaps & Closure Status

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.2` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Remaining Residual Risks & Phase B1 Verification Gates

1. **External GoTrue API Lacks Conditional Preconditions (Accepted Architectural Constraint):**
   - `supabase.auth.admin.updateUserById()` does not support `If-Match`, version preconditions, or remote execution guarantees. Mitigated by never auto-clearing `rotation_pending` on `auth_result_unknown` and following `FINAL_V33_EXTERNAL_AUTH_RECOVERY_SAFETY_CORRECTION.md` (elapsed time is never treated as proof of remote termination).
2. **Live Supabase Verification Items (Deferred to Approved Phase B1):**
   - Exact `auth.role()` / `session_user` behavior in `SECURITY DEFINER` RPCs under `service_role` vs `postgres` migration runner.
   - Exact `auth.sessions` delete permissions for `postgres`-owned `SECURITY DEFINER` RPCs.
3. **Pre-`006` Read-Only Classification Execution:**
   - Must be run and verified (`AMBIGUOUS_UNCLASSIFIED == 0`, `DUPLICATE_OR_CONFLICT == 0`) before `006` is applied.
4. **Implementation & Test Execution Pending Phase B1 Approval:**
   - All `006`/`007` DDL and all specification-only tests `T01`–`T149` remain **unimplemented and unexecuted** until Owner approves Phase B1.
