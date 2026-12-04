# DPDC Bill Manager 2.0 — v2.5 Cross-Document Consistency Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.5` (Documentation-Only Audit)

---

## 1. Superseded Instructions & Cross-Document Alignment

| Document | Superseded v2.4 Instruction | Aligned v2.5 Specification |
| :--- | :--- | :--- |
| `FINAL_V24_AUTHENTICATION_AND_SESSION_CORRECTION.md` | Cleared `must_change_password = FALSE` *before* issuing `new_session` and relied on `signOut({ scope: 'others' })` to invalidate old sessions. | Marked superseded by `v2.5`: `new_session` is issued *before* committing `min_session_created_at = new_session.created_at` + `must_change_password = FALSE` in one atomic DB transaction. |
| `FINAL_SECURITY_AND_RLS_SPECIFICATION.md` | Checked `auth.uid()` and `must_change_password = FALSE` without checking `auth.sessions` / `min_session_created_at`. | Added `public.is_current_session_valid()` (`SET search_path = ''`) into `has_completed_password_setup()`, `is_property_owner()`, and `can_access_tenancy()`. |
| `FINAL_V22_TENANT_ACCESS_AND_SESSION_ENFORCEMENT.md` | Referenced `complete-first-login-password-change` without `min_session_created_at`. | Updated to reference `FINAL_V25_PASSWORD_CHANGE_WORKFLOW_CORRECTION.md` and `is_current_session_valid()`. |
| `FINAL_TENANT_ACCOUNT_PROVISIONING_AND_RECOVERY.md` | Step 6 cleared `must_change_password = FALSE` before `signOut({ scope: 'others' })`. | Updated Step 6 to reference atomic `v2.5` `min_session_created_at` cutoff + fresh session issuance. |
| `FINAL_V24_CROSS_DOCUMENT_CONSISTENCY_AUDIT.md` & `FINAL_V24_REMAINING_SECURITY_GAPS.md` | Noted short-lived JWT window as an unresolved exposure window after refresh-token revocation. | Marked mitigated by `v2.5` `is_current_session_valid()` (`auth.sessions` + `min_session_created_at`). |
| `FINAL_PHASE_B_APPROVAL_CHECKLIST.md` | Referenced `v2.3` package for Owner sign-off. | Updated to reference `v2.5` (`FINAL_V25_*.md`) and tests `T01`–`T36`. |
