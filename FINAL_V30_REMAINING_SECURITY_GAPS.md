# DPDC Bill Manager 2.0 — v3.0 Remaining Security Gaps & Open Items

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.0` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Remaining Residual Risks & Implementation-Phase Gates

1. **Planned `006`/`007` Policies Are Specification-Only Until Phase B1/C Execution:**
   - Inspected `database/migrations/001`–`005` currently still enforce single-owner `auth.uid() = user_id` / `storage.foldername(name)[1]` without `is_current_session_valid()` or `owner_memberships` checks.
   - Multi-property isolation and Tenant/Orphan/PIM protections take effect **only** after `006` and `007` are written, reviewed, and applied in Phase B1/C.
2. **Manual Dashboard Drift Bounded by `max_verification_age` (Not Instantaneous):**
   - Without native GoTrue config-change webhooks, manual Dashboard edits to JWT/session timeouts remain bounded by `max_verification_age` (e.g., <= 1 hour) until the next scheduled `GET /v1/projects/{ref}/config/auth` reconciliation check.
3. **Orphaned `auth.users` Cleanup Cron:**
   - While orphaned Auth users have zero RLS/Storage access (`FINAL_V29_ORPHAN_AUTH_USER_SECURITY_CORRECTION.md`), a scheduled cleanup job is still recommended in Phase B1/C to delete unresolved `provisioning.orphaned_auth_user` accounts older than 24 hours.
4. **Local-Only Owner Mode Backup Before `006`:**
   - Existing 1.0 Owners must complete the pre-migration Dexie JSON backup rehearsal and offline PIM passphrase check (`FINAL_PHASE_B_APPROVAL_CHECKLIST.md`) before Phase B1 begins.
5. **Pre-B1 Approval Gate Remains Open:**
   - Specification-only test cases `T01`–`T108` have **not** been executed; Phase B1 remains **NOT APPROVED** until Owner sign-off.
