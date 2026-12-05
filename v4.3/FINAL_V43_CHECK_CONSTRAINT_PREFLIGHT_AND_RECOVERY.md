# DPDC Bill Manager 2.0 — v4.3 CHECK Constraint Preflight & Recovery

**Document Version:** `4.3` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Mandatory Read-Only Preflight Checks (**NOT EXECUTED**)

Before `ALTER TABLE ... SET NOT NULL` and `chk_saga_state_step_resume_valid_v42` validation run:

1. **NULL Column Audit:** Count `NULL` values in `state`, `last_completed_step`, `old_auth_user_id`, `generation`, `idempotency_key`, and `resume_state` (where `state = 'recovery_required'` or in-flight checkpoint).
2. **Invalid Combination & Unknown State Audit:** Count rows failing the 15-state `CASE` rules or having `state NOT IN (...)`.
3. **Duplicate Active Saga Audit:** Count `old_auth_user_id` with `> 1` non-terminal saga row.
4. **Repairable vs Ambiguous Separation:**
   - **Automatically Repairable:** Only rows where authoritative DB/Auth evidence (`v4.0`/`v4.1` evidence spec) proves the exact `last_completed_step` / `resume_state`.
   - **Ambiguous Rows:** Any row lacking authoritative evidence -> **migration aborts (`RAISE EXCEPTION`)** for explicit, auditable manual reconciliation (never fabricates historical progress!).

---

## 2. Failure, Locking & Rollback Semantics

- `ALTER TABLE ... ALTER COLUMN ... SET NOT NULL` acquires `ACCESS EXCLUSIVE` on `private.identity_replacement_sagas`. If any `NULL` remains, `SET NOT NULL` fails immediately and the entire transaction rolls back cleanly.
- Existing valid `chk_saga_state_step_resume_valid` remains active while `chk_saga_state_step_resume_valid_v42` is added `NOT VALID` and `VALIDATE CONSTRAINT` runs; only after validation succeeds is the old constraint dropped and `_v42` renamed.
- Safe retryable idempotency: fixing reported rows and re-running the migration TX succeeds cleanly.
