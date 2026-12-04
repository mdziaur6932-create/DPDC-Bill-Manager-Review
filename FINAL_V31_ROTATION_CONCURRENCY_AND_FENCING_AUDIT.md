# DPDC Bill Manager 2.0 — v3.1 Rotation Concurrency & Fencing Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` (Documentation-Only Correction — Phase B1 NOT Approved)

---

## 1. Why the v3.0 30-Second Stale Takeover Was Insufficient

A PostgreSQL `SELECT ... FOR UPDATE` lock held during DB RPC #1 is **released when RPC #1 commits**. It does **not** remain active while the Edge Function makes an external HTTP call to `auth.admin.updateUserById()`.

If Worker A is delayed >30 seconds on the Auth HTTP call and Worker B takes over after 30 seconds:
- Worker A could return late and overwrite `auth.users` password or corrupt invitation/session state unless fenced.

---

## 2. Monotonic Generation Fencing & Compare-and-Set (CAS) Strategy

### Fencing Columns
- `private.user_session_controls.active_rotation_generation BIGINT NOT NULL DEFAULT 0`
- `private.user_session_controls.rotation_pending BOOLEAN NOT NULL DEFAULT FALSE`
- `private.credential_rotation_attempts.fencing_token BIGINT NOT NULL`
- `private.credential_rotation_attempts.worker_id UUID NOT NULL`
- `private.credential_rotation_attempts.state TEXT CHECK (state IN ('deny_committed', 'completed', 'superseded', 'aborted_active_user', 'failed_needs_retry'))`

### Rules Enforced on Every Transition
1. **RPC #1 (Acquire & Fence):**
   - Acquires `FOR UPDATE` on `private.user_session_controls` and `private.tenant_login_aliases`.
   - Checks `idempotency_key`:
     - If `'completed'` -> return `{ status: 'already_completed_rotate_again_if_lost' }`.
     - If `'deny_committed'` and age `< 30s` -> reject `409 Conflict (rotation_in_progress)`.
     - If `'deny_committed'` and age `>= 30s` -> mark prior attempt `'superseded'`, increment `active_rotation_generation` from `G` to `G + 1`, keep `rotation_pending = TRUE`, insert new attempt with `fencing_token = G + 1`.
2. **RPC #2 (Atomic CAS Commit):**
   - `UPDATE private.user_session_controls ... WHERE auth_user_id = p_auth_user_id AND active_rotation_generation = p_fencing_token AND rotation_pending = TRUE RETURNING *`.
   - If `0` rows updated (because Worker B already bumped generation to `G + 1`), Worker A's RPC #2 **aborts immediately** (`RAISE EXCEPTION 'stale_fencing_token'`), never clears `rotation_pending`, never rotates invitations, and never deletes newer sessions.

---

## 3. Explicit Limitation of External Auth API Fencing & Serialized Mitigation

### Honest Architectural Limitation
Supabase's `auth.admin.updateUserById(userId, { password })` does **not** accept a PostgreSQL fencing token or conditional `If-Match` header. Therefore, **PostgreSQL cannot prevent a delayed in-flight HTTP request from Worker A from reaching GoTrue after Worker B has already started**.

### Safe Handling of Delayed / Out-of-Order Auth Responses
1. **Fail-Closed Guarantee:** Even if Worker A's delayed `updateUserById()` hits GoTrue *after* Worker B committed `G + 1` and cleared `rotation_pending`, Worker A **cannot** pass RPC #2's `fencing_token` CAS check, so it can never return `newTempPassword_A` to the UI or mismatch `invitation_B`.
2. **Serialized Workflow Mitigation (Recommended for Implementation):**
   - Enforce a **longer stale takeover cooldown** (e.g., `60s` > Edge Function HTTP timeout `15s`) so Worker A's Auth HTTP request has already timed out/aborted before Worker B is permitted to take over.
   - If Worker B supersedes a `>= 60s` attempt whose Auth execution status is unknown, **keep `rotation_pending = TRUE`** until Worker B finishes its own `updateUserById()` + fenced RPC #2; if Worker A's delayed Auth update somehow landed after Worker B's `updateUserById()`, the Tenant's `tempPassword_B` will fail login and the Owner simply triggers one clean serialized retry (`G + 2`) while `must_change_password = TRUE` remains intact.
