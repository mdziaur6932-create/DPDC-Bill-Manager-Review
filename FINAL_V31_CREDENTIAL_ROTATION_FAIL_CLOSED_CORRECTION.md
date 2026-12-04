# DPDC Bill Manager 2.0 — v3.1 Credential Rotation Fail-Closed Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` *(Updated in `v3.2` by `FINAL_V32_EXTERNAL_AUTH_LATE_REQUEST_RACE_AUDIT.md` & `FINAL_V32_CREDENTIAL_ROTATION_STATE_MACHINE.md`: no automatic takeover or `rotation_pending` clear while `auth_result_unknown`; `>= 120s` drain window required — Phase B1 NOT Approved)*

---

## 1. Critical Gap Found in v3.0

In `FINAL_V30_CREDENTIAL_ROTATION_SAGA_AND_RECOVERY.md`, the sequence was:
1. DB RPC #1 acquires lock.
2. `auth.admin.updateUserById()` changes the temporary password.
3. DB RPC #2 updates `min_session_created_at`, deletes `auth.sessions`, and rotates the invitation.

**Why this was unsafe:** If Step 2 (`updateUserById`) succeeded and Step 3 failed, `min_session_created_at` had **not** yet advanced. Any previously issued Access JWT remained valid against RLS and Storage policies until natural JWT `exp` expiry. Neither `temp_password_expires_at` nor `DELETE FROM auth.sessions` alone automatically invalidates an already-minted Access JWT.

---

## 2. Fail-Closed Server-Side Security State (`rotation_pending`)

Add `rotation_pending BOOLEAN NOT NULL DEFAULT FALSE` and `active_rotation_generation BIGINT NOT NULL DEFAULT 0` to `private.user_session_controls` (`REVOKE ALL` from `PUBLIC, anon, authenticated`).

### Mandatory Enforcement in Every RLS & Storage Helper
`public.is_current_session_valid()` **must** check `v_ctrl.rotation_pending IS NOT TRUE`:
- While `rotation_pending = TRUE`, `public.is_current_session_valid()` returns **`FALSE`**.
- Because every Owner, Tenant, Manager, PIM, and Storage (`dpdc-attachments`, `dpdc-backups`, `dpdc-bill-pdfs`) policy calls `public.is_current_session_valid()` (directly or via `is_property_owner`, `can_access_tenancy`, `has_completed_password_setup`, `is_authorized_manager`, `is_active_owner`), **every existing Access JWT for that account is denied immediately at the PostgreSQL/Storage engine**, even before `updateUserById()` is called.

---

## 3. Corrected Fail-Closed, Recoverable Rotation Sequence

*(Note: Supabase Auth Admin API and PostgreSQL are separate services, **not** one distributed transaction.)*

1. **Step 1 — Durable Attempt & Commit Deny State (DB RPC #1):**
   - Verify Owner authorization (`public.is_property_owner(p_property_id)` AND `public.is_current_session_valid()`).
   - Verify target `private.tenant_login_aliases.must_change_password = TRUE` (if `FALSE`, abort password rotation and run Case A invitation-only reissue).
   - Atomically:
     - Increment `private.user_session_controls.active_rotation_generation` to `G` and set **`rotation_pending = TRUE`**.
     - Insert `private.credential_rotation_attempts` (`state = 'deny_committed'`, `fencing_token = G`, `idempotency_key`).
   - **Commit RPC #1 before calling Supabase Auth.** From this instant onward, all existing Access JWTs for the target user are denied by RLS and Storage.
2. **Step 2 — External Auth Password Update (Edge Function):**
   - Generate `newTempPassword` in volatile Edge Function memory only (never persisted).
   - Call `auth.admin.updateUserById(auth_user_id, { password: newTempPassword })`.
3. **Step 3 — Atomic Completion & Clear `rotation_pending` (DB RPC #2, fenced by `G`):**
   - Execute compare-and-set (`WHERE auth_user_id = p_auth_user_id AND active_rotation_generation = G AND rotation_pending = TRUE`). If CAS fails, abort without clearing `rotation_pending`.
   - Inside this **single PostgreSQL transaction**:
     1. Update `private.tenant_login_aliases` (`temp_password_expires_at = pg_catalog.now() + INTERVAL '72 hours'`, `failed_login_attempts = 0`, `locked_until = NULL`).
     2. Update `private.user_session_controls.min_session_created_at = pg_catalog.now()`.
     3. Delete target-user rows from `auth.sessions WHERE user_id = p_auth_user_id`.
     4. Cancel prior `'pending'` `public.tenant_invitations` for `(property_id, unit_id)` (`status = 'cancelled'`).
     5. Insert new `public.tenant_invitations` (`token_hash = SHA-256(new_raw_token)`, `status = 'pending'`, 7-day expiry).
     6. Update `private.credential_rotation_attempts.state = 'completed'`.
     7. Clear `private.user_session_controls.rotation_pending = FALSE` **only after steps 1–6 succeed**.
     8. Insert `public.audit_logs` (`provisioning.credential_rotated`, zero secrets).
4. **Step 4 — One-Time Owner Delivery:**
   - Return `{ tempPassword: newTempPassword, inviteToken: new_raw_token }` once over HTTPS.

---

## 4. Explicit Session & Token Distinction

| Mechanism | What It Controls | Immediate Effect on Existing Access JWT? |
| :--- | :--- | :---: |
| **Existing Access JWT** | Short-lived bearer token sent to PostgREST / Storage | **Denied immediately** when `rotation_pending = TRUE` OR `iat/session.created_at < min_session_created_at` inside `is_current_session_valid()`. |
| **Refresh Token** | Used to mint new Access JWTs | Invalidated server-side when `auth.sessions` rows are deleted. |
| **`auth.sessions` records** | Server-side session table in `auth` schema | Deleting rows blocks refresh & fails `EXISTS (SELECT 1 FROM auth.sessions ...)` in `is_current_session_valid()`, **not** by JWT signature revocation alone. |
| **Password validity** | `auth.users.encrypted_password` checked at sign-in | Blocks future logins with old password; **does not** invalidate already-issued Access JWTs. |
| **`min_session_created_at`** | Per-user session timestamp floor in `private.user_session_controls` | Immediately denies pre-rotation Access JWTs in `is_current_session_valid()` once committed. |
| **`rotation_pending`** | Pre-Auth-call fail-closed lock flag in `private.user_session_controls` | **Immediately denies all Access JWTs before `updateUserById()` even runs**, closing the Step 2 -> Step 3 crash window. |

---

## 5. Lost HTTP Response & Edge Function Crash Recovery

- **Crash after Step 1 (`deny_committed`), before Step 2:** Account stays fail-closed (`rotation_pending = TRUE`). Owner retries with a new `idempotency_key`; new fenced generation `G+1` runs Step 2 + Step 3 and clears `rotation_pending` upon commit.
- **Crash after Step 2 (`updateUserById` succeeded), before Step 3 commits:** Account stays fail-closed (`rotation_pending = TRUE`). Owner retries with a new `idempotency_key`; `G+1` rotates to `tempPassword2` (since `newTempPassword` was never stored) and commits Step 3 atomically.
- **DB RPC #2 succeeds, HTTP response lost:** Account is valid with `newTempPassword` + new invitation, `rotation_pending = FALSE`, old sessions revoked, but Owner UI missed the response. Owner clicks **Rotate & Reissue Temporary Credential** with a new `idempotency_key`, cleanly rotating to `tempPassword2`.
