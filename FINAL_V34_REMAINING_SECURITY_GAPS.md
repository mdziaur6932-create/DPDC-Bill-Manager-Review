# DPDC Bill Manager 2.0 — v3.4 Remaining Security Gaps & Boundaries

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.4` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Remaining Residual Risks & Explicit Boundaries

1. **External GoTrue Provider Limitation:** GoTrue lacks conditional password updates, remote cancellation, and execution-lifetime guarantees; elapsed time (including 120s) never proves remote termination.
2. **Offline Device Data Limitation:** Server-side RLS, `rotation_pending`, `min_session_created_at`, and `auth.sessions` deletion cannot remotely wipe IndexedDB/Dexie caches or exported files on a disconnected device (`FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`).
3. **No Automatic Push Detection of Late GoTrue Overwrite:** Owner learns via Tenant login failure / telemetry and re-locks via **Lock & Re-Issue**; meanwhile `must_change_password = TRUE` blocks all server-side Tenant business data.
4. **Live Supabase Verification Deferred to Approved Phase B1:** `auth.role()`, `SESSION_USER`, `auth.sessions` delete grants, `private.auth_policy_audit_logs` / `006` `audit_logs` schema, and pre-`006` PIM classification must be verified when Phase B1 is approved.
5. **Pre-B1 Approval Gate:** Specification-only tests `T01`–`T173` have **not** been executed; Phase B1 remains **NOT APPROVED**.
