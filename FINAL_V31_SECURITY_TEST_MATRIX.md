# DPDC Bill Manager 2.0 — v3.1 Security Test Matrix (`T109`–`T130`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` (**SPECIFICATION-ONLY** — Phase B1 NOT Approved; Zero Runtime/SQL Execution Claimed)

> **Important Notice:** Every test case `T109`–`T130` below is **SPECIFICATION-ONLY** and has **not** been executed.

---

## 1. Concurrency, Fencing & Fail-Closed Rotation Tests (`T109`–`T120`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY**) |
| :--- | :--- | :--- | :--- |
| **T109** | Concurrency / Fencing | First worker delayed or times out during `auth.admin.updateUserById()` (`v3.4` updated) | Enters `auth_result_unknown` -> `recovery_required`; account remains locked in `rotation_pending = TRUE`; old Access JWTs denied. |
| **T110** | Concurrency / Fencing | Second automated worker attempts automatic takeover on `auth_result_unknown` (`v3.4` updated) | **REJECTED** — no automatic stale takeover while remote Auth outcome is unknown; `rotation_pending` stays `TRUE`. |
| **T111** | Concurrency / Fencing | Late stale worker returns after explicit Owner recovery started (`G+1`) (`v3.4` updated) | Stale worker's DB RPC #2 CAS (`active_rotation_generation = G`) updates 0 rows and aborts (`stale_fencing_token`); cannot clear `rotation_pending`. |
| **T112** | Concurrency / Fencing | Out-of-order Auth API responses (stale worker overwrites GoTrue after recovery) (`v3.4` updated) | Stale worker DB CAS fails; `must_change_password = TRUE` keeps all Tenant business data blocked (`FINAL_V34_POST_RECOVERY_ACCOUNT_PROTECTION_MATRIX.md`); Owner re-runs recovery. |
| **T113** | Idempotency | Duplicate `idempotency_key` submitted after `'completed'` | Returns `{ status: 'already_completed_rotate_again_if_lost' }`; never replays plaintext password; never mutates Auth. |
| **T114** | Idempotency | Different `idempotency_key`s submitted concurrently for same account | `FOR UPDATE` + `'deny_committed'` / active-attempt unique index rejects second request with `409 Conflict`. |
| **T115** | Crash Recovery | Worker crashes after `auth.admin.updateUserById()` with unrecorded result (`v3.4` updated) | Treated as `auth_result_unknown` -> `recovery_required`; `rotation_pending` stays `TRUE` until explicit Owner recovery (`recover-credential-rotation`). |
| **T116** | Crash Recovery | Worker crashes immediately after DB RPC #1 (`rotation_pending = TRUE` committed, pre-Auth) (`v3.4` updated) | Account stays fail-closed (`rotation_pending = TRUE`); explicit Owner recovery at `G+1` completes rotation and clears flag only on commit. |
| **T117** | DB Failure | DB RPC #2 fails after external `auth.admin.updateUserById()` succeeded | Transaction rolls back; `rotation_pending` remains `TRUE`; prior sessions stay denied until explicit recovery succeeds. |
| **T118** | Recovery State | Explicit Owner recovery runs while account remains blocked (`rotation_pending = TRUE`) (`v3.4` updated) | Owner passes `is_property_owner()` (Owner's own session unaffected), executes fenced `G+1` synchronous `updateUserById()` + atomic DB commit, and clears `rotation_pending` only on commit. |
| **T119** | JWT Denial (REST) | Old Access JWT (valid `exp`, pre-rotation `iat`) attempts direct PostgREST `SELECT` during `rotation_pending = TRUE` | **DENIED** by `is_current_session_valid()` in every table RLS policy. |
| **T120** | JWT Denial (Storage) | Old Access JWT attempts `dpdc-bill-pdfs` / `dpdc-attachments` Storage read during `rotation_pending = TRUE` | **DENIED** by Storage RLS policy calling `is_current_session_valid()`. |

---

## 2. PIM Backfill Precondition & Auth Governance Tests (`T121`–`T130`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY**) |
| :--- | :--- | :--- | :--- |
| **T121** | PIM Backfill | Valid legacy 1.0 Owner (`properties` / PIM data, zero Tenant/Manager signals) | Backfilled into `owner_memberships (status = 'active')`; 100% 1.0 PIM data preserved. |
| **T122** | PIM Backfill | Tenant-only `public.users` row (`tenancies` / `tenant_login_aliases`, zero properties) | **EXCLUDED** from `owner_memberships` backfill; PIM access **DENIED**. |
| **T123** | PIM Backfill | Manager-only `public.users` row (zero properties) | **EXCLUDED** from `owner_memberships` backfill; PIM access **DENIED**. |
| **T124** | PIM Backfill | Orphan `public.users` row (zero properties, zero PIM, zero memberships) | **EXCLUDED** from `owner_memberships` backfill; flagged in classification report. |
| **T125** | PIM Backfill | Duplicate or conflicting `owner_memberships` / `properties.owner_id` | Migration `006` **FAILS SAFELY** (`RAISE EXCEPTION`) before mutating data. |
| **T126** | PIM Backfill | Ambiguous legacy account (unclassified signals) | Excluded & reported; `006` refuses silent Owner privilege promotion. |
| **T127** | PIM Backfill | Pre-existing suspended Owner account | Never backfilled as `'active'`; PIM access remains **DENIED**. |
| **T128** | PIM Backfill | Migration `006` rerun / idempotency check | Second run creates zero duplicate `owner_memberships` rows and preserves existing statuses. |
| **T129** | PIM Backfill | Rollback and restore rehearsal (pre-`006` backup -> restore) | Cleanly restores pre-migration `public.users` and Local-Only Owner Dexie PIM data. |
| **T130** | Auth Governance | Authenticated/non-`service_role` caller invokes `set_auth_policy_max_age` or passes spoofed `p_actor` | Rejected by `REVOKE ALL` + explicit `auth.role() = 'service_role'` guard; audit log records `SESSION_USER` / `auth.role()` only. |
