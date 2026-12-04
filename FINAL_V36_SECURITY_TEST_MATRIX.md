# DPDC Bill Manager 2.0 — v3.6 Security Test Matrix (`T185`–`T202`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.6` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **Status Notice:** Every test case `T185`–`T202` below is **SPECIFICATION-ONLY — NOT EXECUTED**.

---

## v3.6 Security Test Cases (`T185`–`T202`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T185** | Saga Partial Failure (A) | Old identity locked in DB, `updateUserById(old, revoked+...)` fails | Saga enters `recovery_required`; `old` stays `is_permanently_revoked = TRUE`; Owner retry completes email release idempotently. |
| **T186** | Saga Partial Failure (B) | Old email released, `createUser(tenantGmail)` fails | Saga enters `recovery_required` (`new_auth_user_id IS NULL`); neither identity can access data; retry checks Auth before `createUser`. |
| **T187** | Saga Partial Failure (C) | `createUser` succeeds (`new_auth_user_id` saved), DB rebind RPC fails | Saga enters `recovery_required`; retry executes **DB rebind RPC only** against saved `new_auth_user_id` (no second Auth user created). |
| **T188** | Saga Partial Failure (D) | PostgreSQL rebind encounters constraint error mid-TX | Full TX rollback; zero partial rebind; retry succeeds cleanly. |
| **T189** | Gmail Verification (E) | `new_auth_user_id` created with `email_confirm: false`; user attempts activation before confirming Gmail | **REJECTED** (`email_confirmed_at IS NULL`); activation blocked until Gmail verified. |
| **T190** | App Closure (F) | Owner closes app mid-saga (`old_email_released` / `new_identity_created`) | Saga state persisted in `private.identity_replacement_sagas`; Owner reopens app and resumes safely. |
| **T191** | Timeout Recovery (G) | Edge Function times out after `createUser` succeeded remotely | Saga enters `recovery_required`; recovery checks Auth for `tenantGmail` first, binds existing `new_auth_user_id`, never creates duplicate user. |
| **T192** | Idempotent Retry (H) | Owner retries with same `idempotency_key` | Unique `idempotency_key` prevents duplicate saga or second Auth user; returns current saga state. |
| **T193** | Concurrent Owners (I) | Two Owners initiate identity replacement concurrently for same `old_auth_user_id` | `FOR UPDATE` + `uniq_active_identity_replacement` allows 1 winner and rejects 2nd with `409 Conflict`. |
| **T194** | Late GoTrue After Activation (J) | `new_auth_user_id` activates; delayed GoTrue request mutates `old_auth_user_id` password | **HARMLESS** — `old` is banned + `is_permanently_revoked = TRUE`; `new_auth_user_id` unaffected. |
| **T195** | Old Identity Isolation | `old_auth_user_id` attempts PostgREST, RLS, Edge Function, `createSignedUrl()`, PIM, Sync, or invitation acceptance | **100% DENIED** (`is_permanently_revoked = TRUE` + zero memberships). |
| **T196** | Signed URL & Offline Boundary | Pre-existing 60s signed URL or offline Dexie cache checked after replacement | Pre-existing signed URL expires in <= 60s; offline cache purged on reconnect when `old` fails re-auth. |
| **T197** | Rebind Inventory | Inspect `property_memberships`, `tenancies`, `tenant_login_aliases`, `tenant_invitations` after `completed` | All active Tenant references rebound to `new_auth_user_id`; old invitations `'cancelled'`. |
| **T198** | Financial History Preservation | Inspect `bill_results`, `payments`, `audit_logs`, `public.users` after replacement | `public.users(old)` not deleted; `audit_logs` (`provisioning.identity_replaced`) & `bill_results`/`payments` history 100% preserved. |
| **T199** | Storage Path Continuity | `new_auth_user_id` downloads published `dpdc-bill-pdfs` file (`property/{pid}/tenancy/{tid}/bill/{bid}.pdf`) | Succeeds via rebound `tenancies.tenant_user_id` without moving Storage objects. |
| **T200** | Compensation Abort | Owner aborts saga at `new_identity_created` before DB rebind | `deleteUser(new_auth_user_id)` or `permanently_failed`; `old` remains permanently revoked. |
| **T201** | Non-Owner AuthZ Guard | Non-Owner / Tenant attempts to invoke identity replacement or recovery RPC | **REJECTED** by `is_property_owner(property_id)` + `is_current_session_valid()`. |
| **T202** | Auto-Takeover Prevention | Automated background job attempts to take over `recovery_required` saga without Owner authorization | **REJECTED** — no automatic takeover of unresolved Auth operations. |
