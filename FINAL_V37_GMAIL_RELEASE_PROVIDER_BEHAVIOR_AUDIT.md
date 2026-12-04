# DPDC Bill Manager 2.0 — v3.7 Gmail Release Provider Behavior Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.7` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Old Identity Email Release (`updateUserById`) Analysis

Proposed call:
`auth.admin.updateUserById(old_auth_user_id, { email: 'revoked+' + old_auth_user_id + '@invalid.local', email_confirm: true, ban_duration: '876000h' })`

| Question | Documented Behavior vs Phase B1 Verification Gate |
| :--- | :--- |
| **Can the old email be released immediately?** | **Documented:** `updateUserById` with `service_role` applies changes directly without user email confirmation when `email_confirm: true`. **Phase B1 Gate:** Must verify on live project that `auth.users.email` updates synchronously and releases `tenantGmail` immediately. |
| **Do Secure Email Change settings affect it?** | **Documented:** `service_role` admin updates bypass standard client email-change flows. **Phase B1 Gate:** Verify with project's actual `Secure email change` toggle enabled. |
| **Is confirmation required?** | Not when `email_confirm: true` is passed to Admin API (verify in Phase B1). |
| **Can `new_auth_user_id` use `tenantGmail` immediately?** | **Phase B1 Gate:** Verify zero unique-constraint / soft-deleted email / pending-email-change collision in `auth.users` immediately after step 1. |
| **What if `updateUserById` succeeds but response is lost?** | Saga stays in `old_email_release_pending` -> `recovery_required`. On retry, Edge Function calls `auth.admin.getUserById(old_auth_user_id)` and inspects actual `user.email` and `banned_until`: if already `revoked+<old_id>@invalid.local` + banned, advances directly to `old_email_released` without repeating mutation. |
