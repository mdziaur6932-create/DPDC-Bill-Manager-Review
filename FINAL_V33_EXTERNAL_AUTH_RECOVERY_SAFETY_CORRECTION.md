# DPDC Bill Manager 2.0 — v3.3 External Auth Recovery Safety Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.3` *(Extended in `v3.5` by `FINAL_V35_POST_ACTIVATION_LATE_AUTH_MUTATION_AUDIT.md` & `FINAL_V35_TENANT_IDENTITY_REPLACEMENT_ARCHITECTURE.md`: post-activation protection requires Tenant Identity Replacement on `auth_result_unknown` — Phase B1 NOT Approved)*

---

## 1. Reassessment of the v3.2 120-Second Drain Window

In v3.2, `FINAL_V32_EXTERNAL_AUTH_LATE_REQUEST_RACE_AUDIT.md` required a `>= 120 seconds` drain window before `recover-credential-rotation` could run after `auth_result_unknown`.

### Verified Provider Reality (No Authoritative Quiescence Guarantee)
1. **No Provider Lifetime Cap:** Supabase Auth (GoTrue) does **not** document a maximum execution deadline after which an accepted `PUT /admin/users/{id}` password mutation is guaranteed not to execute remotely (`service_role` defaults to no strict `statement_timeout` unless explicitly capped).
2. **Timeouts Do Not Prove Remote Termination:** An Edge Function timeout, HTTP client timeout, socket closure, or 120-second quiet window does **not** prove that GoTrue stopped processing Worker A's earlier request.
3. **Exact Delayed-Request Failure Scenario (Why 120s Still Cannot Guarantee Safety):**
   - Step 1: Worker A (`G`) commits `rotation_pending = TRUE`, enters `auth_request_started`, sends `updateUserById(pw_A)`, and times out -> `auth_result_unknown` -> `recovery_required`.
   - Step 2: After 120 seconds, Worker B runs recovery (`G+1`), sends `updateUserById(pw_R)` (200 OK), commits DB completion, and clears `rotation_pending = FALSE`.
   - Step 3: Worker A's delayed HTTP request arrives at GoTrue *after* 120s and overwrites `pw_R` with `pw_A`.
   - **Result:** Even with a 120-second wait, the account could still be left with `rotation_pending = FALSE` and Auth password `pw_A` instead of `pw_R`.

---

## 2. Explicit Rejection of Time-Only Unblocking

- **v3.3 Policy Rule:** Elapsed time (`30s`, `60s`, or `120s`) **must never** be treated as proof of remote GoTrue request termination and **must never** authorize automatic unblocking of `rotation_pending`.
- We do **not** invent any GoTrue cancellation or external fencing mechanism.

---

## 3. Distinction Across All 5 Control Layers

| Layer | What It Actually Guarantees | What It Does **Not** Guarantee |
| :--- | :--- | :--- |
| **1. DB Fencing (`active_rotation_generation`)** | Prevents stale Worker A from committing DB RPC #2 or clearing `rotation_pending`. | Does **not** stop or roll back Worker A's HTTP call inside GoTrue. |
| **2. Local HTTP Completion** | Edge Function received an HTTP status or timed out locally. | Does **not** prove GoTrue aborted on local timeout. |
| **3. Remote GoTrue Mutation Completion** | GoTrue updated `auth.users.encrypted_password` (last-write-wins). | Exposes no sequence number, `If-Match`, or in-flight status API. |
| **4. Verified Credential Consistency** | Confirms via an isolated server-side sign-in check (`signInWithPassword` / verified login) that the delivered `tempPassword_R` is actually accepted by GoTrue **after** recovery update. | Cannot prevent a hypothetical later GoTrue mutation if an earlier unknown request were still queued indefinitely, though it detects any already-landed overwrite before unblocking. |
| **5. Safe Account Unblocking** | Clears `rotation_pending = FALSE` only after `auth_result_confirmed` + DB completion commit (or explicit Owner-triggered reset if sign-in fails). | Because GoTrue lacks conditional updates, **absolute theoretical elimination of an arbitrarily late GoTrue overwrite is impossible at the provider layer**. |

---

## 4. Fail-Closed Recovery Policy (Zero False Provider Guarantees)

1. **`auth_result_unknown` / `recovery_required`:** `rotation_pending` **remains `TRUE` indefinitely**; zero automatic timers or background jobs may clear `rotation_pending`.
2. **Explicit Owner Recovery (`recover-credential-rotation`):**
   - Requires `is_property_owner(property_id)` + `is_current_session_valid()`.
   - Re-rotates `updateUserById(tempPassword_R)` synchronously (`auth_result_confirmed`), atomically updates `min_session_created_at`, deletes `auth.sessions`, rotates `tenant_invitations`, and logs `provisioning.credential_recovered` (zero secrets).
   - **Optional Post-Rotation Verification Check:** Verify `tempPassword_R` before clearing `rotation_pending` (using a dedicated non-persistent verification or immediate Tenant activation flow while `must_change_password = TRUE` still blocks all business data).
   - **Residual Provider Risk Disclosure:** Explicitly disclose to the Owner that if a previously timed-out GoTrue call somehow executes *after* recovery, `tempPassword_R` will fail login; because `must_change_password = TRUE` is independently enforced on every Tenant PostgREST, Storage, and Edge Function path (`FINAL_V34_POST_RECOVERY_ACCOUNT_PROTECTION_MATRIX.md`), **zero server-side business data access occurs** (while previously downloaded offline device data cannot be remotely wiped — `FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`), and the Owner simply re-runs recovery.
