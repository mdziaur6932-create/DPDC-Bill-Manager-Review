# DPDC Bill Manager 2.0 — v3.1 Security Test Matrix (`T109`–`T130`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` (**SPECIFICATION-ONLY** — Phase B1 NOT Approved; Zero Runtime/SQL Execution Claimed)

> **Important Notice:** Every test case `T109`–`T130` below is **SPECIFICATION-ONLY** and has **not** been executed.

---

## 1. Concurrency, Fencing & Fail-Closed Rotation Tests (`T109`–`T120`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY**) |
| :--- | :--- | :--- | :--- |
| **T109** | Concurrency / Fencing | First worker delayed beyond 30s (or 60s) during `auth.admin.updateUserById()` | Account remains locked in `rotation_pending = TRUE`; old Access JWTs denied. |
| **T110** | Concurrency / Fencing | Second worker attempts takeover after stale threshold | Prior attempt marked `'superseded'`; `active_rotation_generation` increments `G -> G+1`; `rotation_pending` stays `TRUE`. |
| **T111** | Concurrency / Fencing | First worker returns after second worker starts (`G+1`) | First worker's DB RPC #2 CAS (`active_rotation_generation = G`) updates 0 rows and aborts (`stale_fencing_token`); cannot clear `rotation_pending` or overwrite `G+1` invitation. |
| **T112** | Concurrency / Fencing | Out-of-order Auth API responses (Worker A's Auth call lands after Worker B) | Worker A's RPC #2 still fails CAS; if `tempPassword_B` is overwritten in Auth, `rotation_pending` / retry `G+2` recovers cleanly without exposing mismatched credentials. |
| **T113** | Idempotency | Duplicate `idempotency_key` submitted after `'completed'` | Returns `{ status: 'already_completed_rotate_again_if_lost' }`; never replays plaintext password; never mutates Auth. |
| **T114** | Idempotency | Different `idempotency_key`s submitted concurrently for same account | `FOR UPDATE` + `'deny_committed'` age check rejects second request with `409 Conflict (rotation_in_progress)`. |
| **T115** | Crash Recovery | Worker crashes after `auth.admin.updateUserById()` succeeds, before DB RPC #2 | `rotation_pending` stays `TRUE`; next Owner retry (`G+1`) sets `tempPassword2` and completes DB RPC #2 atomically. |
| **T116** | Crash Recovery | Worker crashes immediately after DB RPC #1 (`rotation_pending = TRUE` committed) | Account stays fail-closed (`rotation_pending = TRUE`); retry at `G+1` completes rotation and clears flag. |
| **T117** | DB Failure | DB RPC #2 fails after external `auth.admin.updateUserById()` succeeded | Transaction rolls back; `rotation_pending` remains `TRUE`; prior sessions stay denied until retry succeeds. |
| **T118** | Recovery State | Recovery retry runs while account remains blocked (`rotation_pending = TRUE`) | Owner's retry passes `is_property_owner()` (Owner's own session unaffected), executes fenced `G+1`, and restores account access only on commit. |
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
