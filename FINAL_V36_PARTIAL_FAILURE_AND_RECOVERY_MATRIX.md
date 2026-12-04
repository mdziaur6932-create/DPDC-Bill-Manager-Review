# DPDC Bill Manager 2.0 — v3.6 Partial Failure & Recovery Matrix

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.6` *(Extended with 10 additional Saga failure/email/token scenarios in `FINAL_V37_EXTENDED_SAGA_FAILURE_AND_RECOVERY_MATRIX.md` & `FINAL_V37_AUTH_USER_DISCOVERY_AND_IDEMPOTENCY.md` — Phase B1 NOT Approved)*

---

## Partial Failure & Concurrency Scenarios (A–J)

| Scenario | Persistent DB State | Auth Provider State | Who Can Authenticate? | Who Accesses Tenant Data? | `old` Revocation Active? | Safe Recovery Action | Comp Safe? | Human Action? |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :---: |
| **A. Old revocation succeeds, old email release fails** | `old_identity_locked` -> `recovery_required` | `old` still holds `tenantGmail` (sessions deleted) | Neither (`old` denied by DB `is_permanently_revoked = TRUE`) | **Neither** | **Yes** | Owner retries email release (`updateUserById(old, revoked+...)`); idempotent. | Yes | Retry button |
| **B. Old email release succeeds, new Auth creation fails** | `old_email_released` -> `recovery_required`; `new_auth_user_id IS NULL` | `old` banned & email released; no `new` user | **Neither** | **Neither** | **Yes** | Owner retries `createUser(tenantGmail)` after verifying `getUserByEmail` doesn't already exist. | Yes | Retry button |
| **C. New Auth creation succeeds, DB rebind RPC fails** | `new_identity_created` (`new_auth_user_id` saved) -> `recovery_required` | `new` exists in `auth.users`; `old` banned | `new` can login at Auth, **but** has zero `tenancies` / `property_memberships` | **Neither** | **Yes** | Owner retries **DB rebind RPC only** using saved `new_auth_user_id` (no second `createUser`!). | Yes | Retry button |
| **D. PostgreSQL rebind partially fails** | Full PostgreSQL transaction rollback -> stays `database_rebind_pending` / `recovery_required` | `new` exists; `old` banned | `new` has zero memberships | **Neither** | **Yes** | Single-TX rollback guarantees zero partial DB state; retry rebind RPC cleanly. | Yes | Retry button |
| **E. New identity created, Gmail verification never completes** | `new_email_verification_pending` (`email_confirmed_at IS NULL`) | `new` unconfirmed | Blocked at onboarding (`email_confirmed_at IS NULL` gate) | **Neither** | **Yes** | Resend verification email to `tenantGmail` or Owner aborts/re-invites. | Yes | Tenant/Owner |
| **F. Owner closes app during intermediate state** | Saga persisted in `private.identity_replacement_sagas` | Matches last completed step | `old` permanently revoked; `new` blocked until `completed` | **Neither** | **Yes** | Owner reopens app; UI queries saga status and offers **Resume / Recover**. | Yes | Resume |
| **G. Edge Function times out after successful Auth op** | `old_email_release_pending` or `new_identity_creation_pending` -> `recovery_required` | Auth op actually succeeded remotely | `old` revoked; `new` has zero memberships | **Neither** | **Yes** | Explicit recovery inspects Auth by `old_auth_user_id` / `listUsers` (or `getUserById`) before proceeding — never blindly creates duplicate user. | Yes | Resume |
| **H. Owner retries same request** | `idempotency_key` unique constraint + `uniq_active_identity_replacement` | No duplicate Auth mutation | Unchanged | **Neither** | **Yes** | Returns current saga state or `409 Conflict` if in flight. | Yes | None |
| **I. Two Owners initiate replacement concurrently** | `FOR UPDATE` + `uniq_active_identity_replacement` allows 1 winner, rejects 2nd with `409` | Single Auth flow | Single flow | **Neither** | **Yes** | Second caller receives `409 Conflict (replacement_in_progress)`. | Yes | None |
| **J. New identity activates, old delayed GoTrue call executes afterward** | `completed` on `new_auth_user_id`; `old` stays `is_permanently_revoked = TRUE` | `old` password changed by late call; `new` untouched | **`new` only** (`old` banned + revoked) | **`new` only** | **Yes** | **Zero recovery needed** — late GoTrue mutation on `old` is completely harmless. | N/A | None |
