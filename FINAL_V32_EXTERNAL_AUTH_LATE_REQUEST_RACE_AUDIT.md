# DPDC Bill Manager 2.0 — v3.2 External Auth Late-Request Race Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.2` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Exact Scenario Analysis (Why v3.1 Takeover Still Raced)

In v3.1, if Worker A (`G`) was delayed on `auth.admin.updateUserById()` and Worker B (`G+1`) took over:
1. Worker A acquires `G`, commits `rotation_pending = TRUE`, and sends `updateUserById(pw_A)` (delayed).
2. Worker B takes over `G+1`, calls `updateUserById(pw_B)`, commits DB RPC #2, and sets `rotation_pending = FALSE`.
3. Worker A's delayed Auth request reaches GoTrue and **overwrites `pw_B` with `pw_A`**.
4. Worker A's DB CAS fails because `G` is stale — **but GoTrue is NOT rolled back by a PostgreSQL CAS failure!**

**Confirmed Result Under v3.1:** The account would be left with:
- Auth password `pw_A` (incorrect relative to `pw_B` delivered to the Owner),
- `rotation_pending = FALSE`,
- A `completed` `G+1` DB record, and
- No DB record showing that `G` mutated GoTrue after `G+1`.

---

## 2. Supabase Auth / GoTrue Capability Findings

| Question | Verified Answer |
| :--- | :--- |
| **Does Supabase Auth expose a conditional password-update API?** | **No.** `supabase.auth.admin.updateUserById(uid, { password })` does not accept `If-Match`, `ETag`, or version preconditions; GoTrue applies **last-write-wins**. |
| **Is an idempotency key or version precondition supported?** | **No.** Structural idempotency applies only to identical payloads; concurrent different passwords race with last-write-wins. |
| **Can a timed-out request still be processed remotely?** | **Yes.** Edge Function HTTP timeout or client disconnect does not abort GoTrue once the HTTP request has been received. |
| **Can the Edge Function prove a prior Auth request terminated?** | **No.** GoTrue exposes no in-flight request status endpoint or mutation sequence number on `auth.users`. |
| **Can an in-flight request be safely cancelled?** | **No.** An `AbortController` only drops the caller's socket; it cannot guarantee GoTrue stops processing. |
| **Can retries be serialized without overlapping remote mutations?** | **Not with absolute certainty** if an earlier worker's HTTP call is still `auth_result_unknown`. Overlapping mutations can only be prevented by **refusing automatic takeover while `auth_result_unknown`**, persisting `rotation_pending = TRUE`, and requiring explicit recovery after a quiet drain window (`>= 120s`). |

**Honest Limitation Statement:** Absolute cross-service fencing between PostgreSQL and Supabase Auth (GoTrue) is **not technically possible**. The design therefore **never claims** external fencing; instead, it guarantees **fail-closed persistence** (`rotation_pending = TRUE`) whenever any external Auth mutation outcome is unknown.

---

## 3. Mandatory Safe Recovery Policy

1. **Zero Automatic Unblock on Unknown Outcome:** `rotation_pending` **must never** be cleared while an earlier Auth mutation may still be in flight or its outcome is `auth_result_unknown` / `recovery_required`.
2. **Single Active Attempt Constraint:** Enforce a partial unique index on `private.credential_rotation_attempts(auth_user_id) WHERE state IN ('deny_committed', 'auth_request_started', 'auth_result_confirmed', 'auth_result_unknown', 'db_completion_pending', 'recovery_required')` — preventing concurrent workers from starting overlapping remote mutations.
3. **Explicit Recovery Procedure (`recover-credential-rotation`):**
   - **Persistent Blocked State:** Account remains in `rotation_pending = TRUE` (`is_current_session_valid()` returns `FALSE` for all REST & Storage).
   - **Recovery Authorization:** Caller must pass `is_property_owner(property_id)` and `is_current_session_valid()` (Owner's own session).
   - **Drain Window Guard (`v3.3` Corrected — No Quiescence Proof):** A minimum cooldown (`>= 120 seconds`) may be used only as an operational rate-limit, **never** as proof that an earlier GoTrue request terminated (`FINAL_V33_EXTERNAL_AUTH_RECOVERY_SAFETY_CORRECTION.md`). Elapsed time alone never authorizes unblocking `rotation_pending`.
   - **Auth Password Reconciliation & Credential Reissue:** Recovery marks the prior attempt `'superseded'`, acquires `G+1`, synchronously calls `auth.admin.updateUserById(auth_user_id, { password: tempPassword_R })` in memory, and **only on confirmed HTTP 200 OK** (`auth_result_confirmed`) executes atomic DB completion: updates `temp_password_expires_at`, bumps `min_session_created_at = pg_catalog.now()`, deletes `auth.sessions WHERE user_id = auth_user_id`, rotates `tenant_invitations` hash, logs `provisioning.credential_recovered` (zero secrets), and clears `rotation_pending = FALSE`.
   - **Safe Final Unblock Condition:** `rotation_pending` becomes `FALSE` **only** after a confirmed synchronous `updateUserById()` (`auth_result_confirmed`) is followed by an atomic DB commit matching `fencing_token = G+1`.
