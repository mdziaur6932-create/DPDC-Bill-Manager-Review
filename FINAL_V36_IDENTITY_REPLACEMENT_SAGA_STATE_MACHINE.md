# DPDC Bill Manager 2.0 — v3.6 Identity Replacement Saga State Machine

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.6` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Cross-Service Boundary Reality

Supabase Auth Admin API operations (`auth.admin.updateUserById`, `auth.admin.createUser`, `auth.admin.deleteUser`) and PostgreSQL transactions are **separate distributed services and CANNOT be combined into one atomic transaction**.

To make Tenant identity replacement recoverable under every crash, timeout, or partial failure without ever creating duplicate replacement identities, all state transitions are persisted in `private.identity_replacement_sagas` (`REVOKE ALL FROM PUBLIC, anon, authenticated`):

- `id UUID PRIMARY KEY`
- `idempotency_key UUID NOT NULL UNIQUE`
- `old_auth_user_id UUID NOT NULL REFERENCES auth.users(id)`
- `new_auth_user_id UUID REFERENCES auth.users(id)`
- `property_id UUID NOT NULL REFERENCES public.properties(id)`
- `tenancy_id UUID NOT NULL REFERENCES public.tenancies(id)`
- `initiated_by UUID NOT NULL REFERENCES public.users(id)`
- `generation BIGINT NOT NULL`
- `state TEXT NOT NULL CHECK (state IN ('requested','old_identity_locked','old_email_release_pending','old_email_released','new_identity_creation_pending','new_identity_created','database_rebind_pending','database_rebind_completed','email_dispatch_pending','new_email_verification_pending','activation_pending','completed','recovery_required','compensation_required','permanently_failed'))`
- `last_completed_step TEXT NOT NULL` & `resume_state TEXT` *(v3.8 addition: `FINAL_V38_CANONICAL_SAGA_STATE_MACHINE.md`)*
- `last_error_code TEXT`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`
- **Single Active Saga Constraint:** `CREATE UNIQUE INDEX uniq_active_identity_replacement ON private.identity_replacement_sagas(old_auth_user_id) WHERE state NOT IN ('completed', 'permanently_failed');`

---

## 2. Canonical States, Transitions & Preconditions

| Transition | Preconditions & Row Locking | Atomic? | External Auth? |
| :--- | :--- | :---: | :---: |
| `(none) -> requested -> old_identity_locked` | `is_property_owner(property_id)`, `is_current_session_valid()`, `FOR UPDATE` on `user_session_controls` & `tenancies`; sets `is_permanently_revoked = TRUE`, `rotation_pending = TRUE`, `min_session_created_at = 'infinity'`, `DELETE FROM auth.sessions WHERE user_id = old_auth_user_id`. | Yes (DB) | No |
| `old_identity_locked -> old_email_release_pending` | CAS on `(id, state = 'old_identity_locked', generation)`; Owner authorized. | Yes (DB) | No |
| `old_email_release_pending -> old_email_released` | Edge Function calls `updateUserById(old_auth_user_id, { email: 'revoked+' \|\| old_auth_user_id \|\| '@invalid.local', ban_duration: '876000h' })` and receives 200 OK; DB records `old_email_released`. On timeout/uncertain error -> `recovery_required`. | No (Auth then DB) | **Yes** |
| `old_email_released -> new_identity_creation_pending` | CAS on `state = 'old_email_released'`, `new_auth_user_id IS NULL`. | Yes (DB) | No |
| `new_identity_creation_pending -> new_identity_created` | Edge Function calls `auth.admin.createUser({ email: tenantGmail, password: tempPassword_New, email_confirm: false, app_metadata: { dpdc_saga_id, dpdc_saga_gen } })`; DB immediately persists `new_auth_user_id`. On timeout/uncertain error -> `recovery_required` (uses `FINAL_V37_AUTH_USER_DISCOVERY_AND_IDEMPOTENCY.md`; never auto-creates a second `auth.users` row!). | No (Auth then DB) | **Yes** |
| `new_identity_created -> database_rebind_pending -> database_rebind_completed` | Single PostgreSQL transaction (`FOR UPDATE`): rebinds `property_memberships`, `tenancies`, `tenant_login_aliases`, cancels old `tenant_invitations`, inserts new `tenant_invitations` + generation-bound `activation_token_hash`, logs `provisioning.identity_replaced`. Rollback on error -> `recovery_required` (or `compensation_required` if aborted pre-rebind). | **Yes (DB)** | No |
| `database_rebind_completed -> new_email_verification_pending -> activation_pending` | Explicit verification email dispatched via `resend` (Custom SMTP) or `generateLink` + custom mailer (`FINAL_V37_AUTH_EMAIL_VERIFICATION_DELIVERY_ARCHITECTURE.md`); `email_confirmed_at IS NULL` initially; Owner receives `tempPassword_New` + invite once. | Yes (DB) | Email dispatch |
| `activation_pending -> completed` | Tenant verifies Gmail (`email_confirmed_at IS NOT NULL`), accepts invitation, and consumes generation-bound single-use `activation_token` -> `must_change_password = FALSE`. | **Yes (DB)** | No |
| `any_in_flight -> recovery_required` | Any Auth timeout/5xx, Edge crash, or DB rebind failure. **Zero automatic takeover** of unresolved Auth calls; requires explicit Owner recovery (`is_property_owner`). | Yes (DB) | No |
| `new_identity_created -> compensation_required -> permanently_failed` | Explicit Owner abort before DB rebind: deletes unlinked `new_auth_user_id` (`deleteUser`) or marks `permanently_failed` if unrecoverable (`old_auth_user_id` remains permanently revoked). | No | **Yes** |
