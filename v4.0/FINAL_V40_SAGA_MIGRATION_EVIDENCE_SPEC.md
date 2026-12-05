# DPDC Bill Manager 2.0 — v4.0 Evidence-Based Saga Migration Specification

**Document Version:** `4.0` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Defect Resolved from v3.9

`FINAL_V39_SAGA_MIGRATION_AND_BACKFILL_SPEC.md` mapped historical `state` values directly to `last_completed_step` (e.g., assuming `old_email_released` or `new_identity_created` meant the external Auth step actually succeeded). **v4.0 prohibits inferring external Auth completion from `state` alone.**

---

## 2. Authoritative Evidence Requirements per Legacy State

| Legacy `state` | Authoritative Evidence Required (DB / `auth.users`) | If Evidence Verified -> `last_completed_step` | If Evidence Missing / Contradicted |
| :--- | :--- | :--- | :--- |
| `requested` | Saga row exists (`old_auth_user_id IS NOT NULL`). | `'requested'` | Abort migration (`RAISE EXCEPTION`). |
| `old_identity_locked` | `private.user_session_controls` for `old_auth_user_id` has `is_permanently_revoked = TRUE AND rotation_pending = TRUE`. | `'old_identity_locked'` | Move to `recovery_required`, `resume_state = 'old_identity_lock_pending'` *(v4.1 standardized)*, `last_completed_step = 'requested'`. |
| `old_email_release_pending` | Lock evidence verified; Auth email release not assumed. | `'old_identity_locked'` | `resume_state = 'old_email_release_pending'` (inspect Auth). |
| `old_email_released` | Lock evidence + `auth.users` for `old_auth_user_id` has `email LIKE 'revoked+%@invalid.local'` AND `banned_until IS NOT NULL`. | `'old_email_released'` | Move to `recovery_required`, `resume_state = 'old_email_release_pending'`, `last_completed_step = 'old_identity_locked'`. |
| `new_identity_creation_pending` | `old_email_released` Auth evidence verified; do not assume `new_auth_user_id`. | `'old_email_released'` | `resume_state = 'new_identity_creation_pending'`. |
| `new_identity_created` | `new_auth_user_id IS NOT NULL` AND `auth.users` row exists with `raw_app_meta_data->>'dpdc_saga_id' = saga.id::TEXT`. | `'new_identity_created'` | Move to `recovery_required`, `resume_state = 'new_identity_creation_pending'`, `last_completed_step = 'old_email_released'`. |
| `database_rebind_pending` | `new_identity_created` Auth evidence verified. | `'new_identity_created'` | `resume_state = 'database_rebind_pending'`. |
| `database_rebind_completed` | `new_identity_created` Auth evidence + `tenancies.tenant_user_id = new_auth_user_id` + `property_memberships.user_id = new_auth_user_id`. | `'database_rebind_completed'` | Move to `recovery_required`, `resume_state = 'database_rebind_pending'`, `last_completed_step = 'new_identity_created'`. |
| `email_dispatch_pending` | `database_rebind_completed` DB evidence verified. | `'database_rebind_completed'` | Move to `recovery_required`, `resume_state = 'database_rebind_pending'`. |
| `new_email_verification_pending` | `database_rebind_completed` DB evidence **AND** `provider_accepted` evidence in `private.identity_replacement_email_dispatches` (`v4.1` `FINAL_V41_EMAIL_DISPATCH_EVIDENCE_SPEC.md`). | `'email_dispatched'` | Move to `recovery_required`, `last_completed_step = 'database_rebind_completed'`, `resume_state = 'email_dispatch_pending'`. |
| `activation_pending` | `database_rebind_completed` DB evidence + `auth.users.email_confirmed_at IS NOT NULL`. | `'email_verified'` | If `email_confirmed_at IS NULL`: set `new_email_verification_pending` only if `provider_accepted` exists; else `recovery_required` (`resume_state = 'email_dispatch_pending'`). |
| `completed` | `activation_pending` evidence + `tenant_login_aliases.must_change_password = FALSE` + `activation_token_used_at IS NOT NULL`. | `'completed'` | **Never fabricate `completed`**: move to `recovery_required` / manual reconciliation & abort if inconsistent. |
| `recovery_required` / unknown | Must have verifiable evidence for `last_completed_step` and non-null `resume_state`. | Verified step only | **Abort (`RAISE EXCEPTION`)** for manual reconciliation. |
