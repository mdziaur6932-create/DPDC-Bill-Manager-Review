# DPDC Bill Manager 2.0 — v3.8 Cross-Version Consistency Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.8` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## Symbol-by-Symbol Reconciliation Across v3.6–v3.8

| Symbol / State | Defect Found in v3.6 / v3.7 | v3.8 Resolution |
| :--- | :--- | :--- |
| `email_dispatch_pending` | Used in `FINAL_V37_AUTH_EMAIL_VERIFICATION_DELIVERY_ARCHITECTURE.md` without being in `FINAL_V36_IDENTITY_REPLACEMENT_SAGA_STATE_MACHINE.md` `CHECK` constraint. | Added to canonical `CHECK` constraint in `FINAL_V38_CANONICAL_SAGA_STATE_MACHINE.md` and `FINAL_V36_IDENTITY_REPLACEMENT_SAGA_STATE_MACHINE.md`. |
| `new_email_verification_pending` | Follows `email_dispatch_pending` (previously followed `database_rebind_completed` directly). | Standardized order: `database_rebind_completed -> email_dispatch_pending -> new_email_verification_pending -> activation_pending`. |
| `activation_pending` | Reached only after Gmail verification (`email_confirmed_at IS NOT NULL`) or post-dispatch onboarding; `must_change_password = TRUE` remains enforced until `completed`. | Consistent across v3.6–v3.8. |
| `recovery_required` | Lacked explicit `resume_state` / `last_completed_step` tracking in v3.6. | Added `last_completed_step` and `resume_state` to `private.identity_replacement_sagas`. |
| `compensation_required` & `permanently_failed` | Terminal/pre-rebind abort semantics aligned (`permanently_failed` is terminal; `old_auth_user_id` stays `is_permanently_revoked = TRUE`). | Consistent across v3.6–v3.8. |
| `new_auth_user_id` | Persisted on `new_identity_created` and recovered via `find_auth_user_by_saga_correlation()` on timeout; never duplicated. | Consistent across v3.6–v3.8. |
| `activation_token_hash` | Bound to `(new_auth_user_id, saga_id, generation)`, single-use `activation_token_used_at IS NULL`, rotated if temp credential is reissued. | Consistent across v3.5–v3.8. |
| `app_metadata` | Server/admin-only correlation (`dpdc_saga_id`, `dpdc_saga_gen`); never `user_metadata`. | Consistent across v3.7–v3.8. |
| `email_confirmed_at` | `IS NULL` on `createUser({ email_confirm: false })`; checked server-side (`IS NOT NULL`) before `accept_tenant_invitation()` / password setup. | Consistent across v3.6–v3.8. |
| `must_change_password` | Independent server-side gate (`has_completed_password_setup()`) blocking all Tenant business data until `completed`. | Consistent across v2.4–v3.8. |
