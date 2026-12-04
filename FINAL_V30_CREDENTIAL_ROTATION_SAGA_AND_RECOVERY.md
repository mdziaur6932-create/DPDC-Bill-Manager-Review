# DPDC Bill Manager 2.0 — v3.0 Temporary Credential Rotation Saga & Recovery

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.0` *(Superseded on pre-Auth deny-state ordering & fencing by `FINAL_V31_CREDENTIAL_ROTATION_FAIL_CLOSED_CORRECTION.md` and `FINAL_V31_ROTATION_CONCURRENCY_AND_FENCING_AUDIT.md` — Phase B1 NOT Approved)*

---

## 1. Cross-Service Boundary & Supabase Admin API Reality

In v2.9, temporary credential retry/rotation described `auth.admin.updateUserById()`, a PostgreSQL transaction, session revocation, invitation rotation, and one-time Owner delivery as if they were a single atomic step, and referenced `signOut({ scope: 'global' })`.

### Verified Architectural Facts
1. **Not One Distributed Transaction:** `auth.admin.updateUserById()` (Supabase Auth HTTP API), PostgreSQL state updates (`private.tenant_login_aliases`, `private.user_session_controls`, `public.tenant_invitations`), and the Edge Function HTTP response to the Owner UI are **separate failure domains**.
2. **Supabase Admin Global Session Revocation Reality:** `supabase.auth.signOut({ scope: 'global' })` is a **user-session** client method requiring an active user JWT; `supabase.auth.admin` does **not** expose `admin.signOut(userId)`. From an Edge Function (`SUPABASE_SERVICE_ROLE_KEY`), global revocation for a target `auth_user_id` **must** execute inside a `SECURITY DEFINER` PostgreSQL function/RPC:
   - Set `private.user_session_controls.min_session_created_at = pg_catalog.now()` (immediately invalidating already-issued Access JWTs via `public.is_current_session_valid()`).
   - Delete all rows from `auth.sessions WHERE user_id = p_auth_user_id` (revoking all refresh tokens server-side).
   - Because both live in PostgreSQL, session revocation **is atomic** with the DB rotation transaction.

---

## 2. Saga State Machine (`private.credential_rotation_attempts`)

To make credential rotation idempotent and recoverable across partial failures without **ever** storing plaintext passwords, introduce a private tracking table `private.credential_rotation_attempts` (`REVOKE ALL` from `PUBLIC, anon, authenticated`):

- `id UUID PRIMARY KEY`
- `idempotency_key UUID NOT NULL UNIQUE`
- `auth_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
- `property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE`
- `unit_id UUID NOT NULL REFERENCES public.units(id) ON DELETE CASCADE`
- `initiated_by UUID NOT NULL REFERENCES public.users(id)`
- `state TEXT NOT NULL CHECK (state IN ('lock_acquired', 'auth_password_rotated', 'completed', 'aborted_active_user', 'failed_needs_retry'))`
- `invitation_id UUID REFERENCES public.tenant_invitations(id)`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`

> **Zero Plaintext Secret Rule:** `newTempPassword` exists **only** in Edge Function volatile memory during the request and is **never** written to `credential_rotation_attempts`, `audit_logs`, or any DB column.

---

## 3. Exact Step-by-Step Saga Execution

1. **Step 1 — Acquire Lock & Pre-Check (DB RPC #1):**
   - Verify caller `public.is_property_owner(p_property_id)` and `public.is_current_session_valid()`.
   - Acquire `SELECT ... FOR UPDATE` on `public.tenancies` (`(property_id, unit_id)`) and `private.tenant_login_aliases` (`auth_user_id`).
   - Check `idempotency_key`: if an existing row is `'completed'`, return `{ status: 'already_completed_rotate_again_if_lost' }` (never returns a stored password). If an in-flight row is `'lock_acquired'` or `'auth_password_rotated'` younger than 30s, return `409 Conflict (rotation_in_progress)`.
   - **Active Multi-Property Guard (`must_change_password = FALSE`):** Immediately record `state = 'aborted_active_user'`, **never** call `auth.admin.updateUserById()`, and execute only Case A (cancel prior `'pending'` `tenant_invitations`, insert new `SHA-256(new_raw_token)` invitation, log `provisioning.invitation_reissued`).
   - **Pending Activation (`must_change_password = TRUE`):** Insert `credential_rotation_attempts` with `state = 'lock_acquired'`.
2. **Step 2 — Auth Password Rotation (External HTTP Call):**
   - Generate `newTempPassword` in Edge Function memory.
   - Call `auth.admin.updateUserById(auth_user_id, { password: newTempPassword })`.
   - Immediately invalidates the prior temporary password in `auth.users`.
3. **Step 3 — Atomic DB Commit & Session Revocation (DB RPC #2):**
   - Update `credential_rotation_attempts.state = 'auth_password_rotated'` -> `'completed'`.
   - Update `private.tenant_login_aliases`: `temp_password_expires_at = pg_catalog.now() + INTERVAL '72 hours'`, `failed_login_attempts = 0`, `locked_until = NULL`.
   - **Atomic Session Revocation:** Update `private.user_session_controls.min_session_created_at = pg_catalog.now()` AND `DELETE FROM auth.sessions WHERE user_id = auth_user_id`.
   - Cancel prior `'pending'` `public.tenant_invitations` for `(property_id, unit_id)` (`status = 'cancelled'`).
   - Insert new `public.tenant_invitations` (`token_hash = SHA-256(new_raw_token)`, `status = 'pending'`, 7-day expiry).
   - Insert `public.audit_logs` (`provisioning.credential_rotated`, zero secrets).
4. **Step 4 — One-Time Owner Delivery:**
   - Return `{ tempPassword: newTempPassword, inviteToken: new_raw_token }` once over HTTPS to the Owner UI.

---

## 4. Partial-Failure Recovery Matrix (All 7 Cases)

| Failure Scenario | Exact System State | Safe Idempotent Recovery |
| :--- | :--- | :--- |
| **1. `updateUserById()` succeeds, DB RPC #2 fails** | `auth.users` has `newTempPassword` (unrecorded); `credential_rotation_attempts` stays `'lock_acquired'`; old `tenant_invitations` still active; old sessions may still exist until RPC #2 succeeds. | Edge Function marks attempt `'failed_needs_retry'` (best-effort) and returns retryable `503`. Next Owner retry generates a **fresh** `tempPassword2`, calls `updateUserById()`, and completes RPC #2 atomically (revoking sessions & rotating invitation). |
| **2. DB RPC #2 succeeds, HTTP response lost** | Auth password, `temp_password_expires_at`, `min_session_created_at`, `DELETE FROM auth.sessions`, and new `tenant_invitations` are all committed; Owner UI never saw `newTempPassword`. | Because plaintext passwords are never stored, the lost credential is unrecoverable. Owner clicks **Rotate & Reissue Temporary Credential** with a new `idempotency_key`, cleanly rotating to `tempPassword2` + new invitation. |
| **3. Password rotates, Owner never receives credential** | Same as #2: old temp password is invalid; Owner has no valid password to hand to Tenant. | Owner triggers **Rotate & Reissue Temporary Credential** (`must_change_password = TRUE` check still passes), issuing `tempPassword2` once. |
| **4. Invitation creation fails** | Inside DB RPC #2, invitation insert is in the **same PostgreSQL transaction** as `tenant_login_aliases` and `user_session_controls` -> entire RPC #2 rolls back cleanly (equivalent to Case #1). | Retry runs Step 2 + Step 3 cleanly with a fresh `newTempPassword` and new invitation token. |
| **5. Session revocation fails** | Because session revocation (`min_session_created_at` + `DELETE FROM auth.sessions`) runs **inside** DB RPC #2 (`SECURITY DEFINER`), it cannot partially succeed without committing or rolling back with the rest of RPC #2. | If DB RPC #2 fails, old sessions remain bounded by `temp_password_expires_at` and retry executes full atomic revocation. |
| **6. Two concurrent retries occur** | Both call DB RPC #1; `SELECT ... FOR UPDATE` on `tenancies` + `tenant_login_aliases` serializes them; `idempotency_key` or in-flight `'lock_acquired'` check rejects the second with `409 Conflict`. | Only one rotation proceeds; zero split-brain between Auth password and invitation hash. |
| **7. Retry occurs while previous rotation is incomplete** | `credential_rotation_attempts` shows `'lock_acquired'` within stale threshold (30s). | Rejected with `409 Conflict (rotation_in_progress)`. Once >30s stale (crashed Edge Function), next retry supersedes the stale attempt, sets it `'failed_needs_retry'`, and runs a fresh rotation. |
