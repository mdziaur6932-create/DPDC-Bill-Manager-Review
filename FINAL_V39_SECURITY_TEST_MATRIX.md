# DPDC Bill Manager 2.0 — v3.9 Security Test Matrix (`T237`–`T254`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **Status Notice:** Every test case `T237`–`T254` below is **SPECIFICATION-ONLY — NOT EXECUTED**.

---

## v3.9 Security Test Cases (`T237`–`T254`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T237** | Partial Unique Index | Create `uniq_active_identity_replacement` and attempt duplicate active Saga for same `old_auth_user_id` | Standalone `CREATE UNIQUE INDEX` succeeds; second active Saga insert fails with unique violation (`23505`). |
| **T238** | Terminal Saga Follow-Up | Earlier Saga reaches `completed` (`old_0 -> new_1`); new Saga started for `old_auth_user_id = new_1` | Succeeds cleanly; `old_0` remains `is_permanently_revoked = TRUE` forever. |
| **T239** | Rebind Rollback & Durable Recovery | Inner rebind subtransaction hits constraint error mid-rebind | Inner writes roll back 100%; outer `EXCEPTION` block durably commits `state = 'recovery_required'`, `last_completed_step = 'new_identity_created'`, `resume_state = 'database_rebind_pending'`. |
| **T240** | Uncertain DB TX Outcome | Edge Function times out waiting for rebind RPC | Recovery inspects Saga row first; if `database_rebind_completed`, advances to `email_dispatch_pending` without duplicate rebind. |
| **T241** | Saga Migration Backfill | Existing Saga rows in `requested`, `new_identity_created`, `completed` migrated | `last_completed_step` & `resume_state` backfilled deterministically; `NOT NULL` enforced. |
| **T242** | Unknown Historical State | Saga table contains an unknown/invalid historical `state` value during migration | Migration **ABORTS (`RAISE EXCEPTION`)** fail-closed without inventing step values. |
| **T243** | Missing `last_completed_step` | `recovery_required` row has `resume_state IS NULL` during migration | Migration **ABORTS (`RAISE EXCEPTION`)** for manual reconciliation. |
| **T244** | Reissue Auth 200 + DB Failure | `rotation_pending = TRUE`, `updateUserById` returns 200 OK, DB RPC #2 rolls back | `rotation_pending` stays `TRUE`; business data 100% blocked; Owner retries synchronous `updateUserById(newPassword2)` + DB RPC #2. |
| **T245** | Reissue DB Outcome Unknown | `updateUserById` returns 200 OK, DB RPC #2 times out with uncertain commit | Escalates to fresh Identity Replacement Saga (`new_auth_user_id_2`); never exposes unconfirmed password. |
| **T246** | `rotation_pending` Enforcement | Attempt Tenant PostgREST/Storage/Edge access while `rotation_pending = TRUE` after DB failure | **DENIED** across all paths (`is_current_session_valid() = FALSE`). |
| **T247** | Token Generation Mismatch | Consume `activation_token` from generation `G` after reissue/rotation bumped to `G+1` | **REJECTED** by generation-bound CAS. |
| **T248** | Auth Lookup (0 Matches) | `find_auth_user_by_saga_correlation()` finds 0 matching rows | Returns `(NULL, 0)`. |
| **T249** | Auth Lookup (1 Match) | `find_auth_user_by_saga_correlation()` finds exactly 1 matching row | Returns `(matched_auth_user_id, 1)`. |
| **T250** | Auth Lookup (>1 Matches) | `find_auth_user_by_saga_correlation()` finds 2+ matching rows | Returns `(NULL, match_count)` — never selects an arbitrary row; Saga halts (`permanently_failed`). |
| **T251** | Missing Schema `USAGE` | `service_role` lacks `USAGE` on `private` vs granted `USAGE` | `GRANT USAGE ON SCHEMA private TO service_role` verified; `anon`/`authenticated` have zero `USAGE`. |
| **T252** | Unauthorized RPC Call | `anon` or `authenticated` attempts `private.find_auth_user_by_saga_correlation()` | **DENIED** by `REVOKE ALL` and `COALESCE(auth.role(), '') <> 'service_role'` guard. |
| **T253** | Concurrent Owner Recovery | Two Owners invoke recovery RPC simultaneously for same Saga | `FOR UPDATE` on Saga row + `uniq_active_identity_replacement` serializes 1 winner, rejects 2nd (`409`). |
| **T254** | Escalation Old Isolation | After `new_auth_user_id` escalates to `new_auth_user_id_2`, both `old_0` and `new_1` attempt access | Both `old_0` and `new_1` **100% DENIED** (`is_permanently_revoked = TRUE`). |
