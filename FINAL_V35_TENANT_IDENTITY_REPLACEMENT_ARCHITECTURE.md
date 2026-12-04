# DPDC Bill Manager 2.0 — v3.5 Credential Isolation & Tenant Identity Replacement Architecture

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.5` *(Extended in `v3.6` by the persistent distributed Saga & recovery specifications in `FINAL_V36_IDENTITY_REPLACEMENT_SAGA_STATE_MACHINE.md`, `FINAL_V36_PARTIAL_FAILURE_AND_RECOVERY_MATRIX.md`, `FINAL_V36_IDENTITY_REFERENCE_AND_REBIND_INVENTORY.md`, `FINAL_V36_OLD_IDENTITY_PERMANENT_ISOLATION_AUDIT.md`, and `FINAL_V36_GMAIL_RELEASE_AND_AUTH_CREATION_AUDIT.md` — Phase B1 NOT Approved)*

---

## 1. Architecture Comparison (A vs B vs C vs D)

| Dimension | A: Reuse Same `auth.users.id` + Rotate Password | B: **Identity Replacement on `auth_result_unknown` (Recommended)** | C: Additional Independent Factor (Gmail OTP / MFA) | D: Generation-Bound Single-Use Activation Token |
| :--- | :--- | :--- | :--- | :--- |
| **Can old GoTrue request affect new identity?** | **YES** (GoTrue last-write-wins on same `uid`). | **NO** (targets `auth_user_id_old`; cannot touch `auth_user_id_new`). | **YES** (password on same `uid` can still be overwritten). | **YES** (same `uid` password can still be overwritten post-activation). |
| **Old sessions valid?** | Denied once `min_session_created_at` bumps. | **Permanently denied** (`is_permanently_revoked = TRUE` + `auth.sessions` deleted). | Same as A. | Same as A. |
| **Old identity membership access?** | Still bound to same `uid`. | **Zero access** (`property_memberships`, `tenancies`, `tenant_login_aliases` rebound to `auth_user_id_new`). | Same as A. | Same as A. |
| **Storage & Signed URLs** | Same `uid`; already-issued 60s URLs unaffected by session revoke. | `dpdc-bill-pdfs` checks `can_access_tenancy` (`auth_user_id_new` only); old 60s signed URLs still expire in <= 60s. | Same as A. | Same as A. |
| **Invitations & Gmail verification** | Same `uid`. | New invitation hash bound to `auth_user_id_new`; Gmail re-verified on `auth_user_id_new`. | Extra OTP step at login/setup. | Binds setup to verified Gmail + token. |
| **PIM, Sync, Audit, Billing Ownership** | Preserved on same `uid`. | **Preserved:** `auth_user_id_old` is **banned/disabled (not hard-deleted)** so `public.users` / `audit_logs` FKs stay intact; `bill_results` & `payments` stay linked to `tenancy_id` / `property_id`; `tenancies.tenant_user_id` & `property_memberships.user_id` rebound atomically to `auth_user_id_new`. | Preserved. | Preserved. |
| **UX & Operational Cost** | Lowest friction, **unsafe post-activation**. | Moderate (Tenant activates with new credentials; Owner gets fresh one-time password). | Higher UX friction. | Low-moderate friction; **incomplete alone**. |
| **Residual Risks** | Post-activation `pw_A` takeover (`FINAL_V35_POST_ACTIVATION_LATE_AUTH_MUTATION_AUDIT.md`). | Email uniqueness in `auth.users` requires freeing/aliasing or banning `auth_user_id_old` email (see Section 2). | Requires MFA enrollment before activation. | Does not prevent post-activation GoTrue overwrite on same `uid`. |

---

## 2. Identity Replacement Protocol (`auth_user_id_old` -> `auth_user_id_new`)

*(Note: Case A active multi-property users with `must_change_password = FALSE` **never** have their password rotated, so they never enter `auth_result_unknown`.)*

1. **Permanent Isolation of `auth_user_id_old`:**
   - **Honest Provider Note:** Banning/disabling `auth_user_id_old` in GoTrue (`ban_duration = '876000h'`) does **not** cancel an already-accepted GoTrue request on `auth_user_id_old` — instead, it renders that request **harmless**.
   - Update `private.user_session_controls` for `auth_user_id_old`: set `is_permanently_revoked = TRUE`, `rotation_pending = TRUE`, `min_session_created_at = 'infinity'`, and `DELETE FROM auth.sessions WHERE user_id = auth_user_id_old`.
   - Remove/reassign `public.property_memberships` (`user_id`), `public.tenancies` (`tenant_user_id`), `private.tenant_login_aliases` (`auth_user_id`), and cancel all `public.tenant_invitations` for `auth_user_id_old`.
   - **Audit Preservation:** Keep `auth_user_id_old` row in `auth.users` (banned + email renamed/released to a tombstone alias e.g. `revoked+<uuid>@invalid.local` so the Tenant's real Gmail can be bound to `auth_user_id_new`), preserving `public.audit_logs` (`provisioning.identity_replaced`) and `bill_results` history with zero cascade deletion.
2. **Creation & Atomic Rebinding to `auth_user_id_new`:**
   - Call `auth.admin.createUser({ email: tenantGmail, password: tempPassword_New, email_confirm: false })` -> creates `auth_user_id_new` (`on_auth_user_created` creates `public.users` + fresh `user_session_controls`).
   - Execute atomic PostgreSQL rebind RPC: rebinds `tenancies.tenant_user_id`, `property_memberships.user_id`, `private.tenant_login_aliases.auth_user_id`, inserts new `SHA-256(inviteToken)` in `tenant_invitations`, marks old rotation attempt `'superseded_by_identity_replacement'`, and logs `provisioning.identity_replaced`.
   - If `auth.admin.createUser()` fails, compensate cleanly; `auth_user_id_old` stays permanently revoked (`is_permanently_revoked = TRUE`).
