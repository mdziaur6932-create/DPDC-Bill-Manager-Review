# DPDC Bill Manager 2.0 — v4.2 PostgreSQL CHECK Constraint NULL Semantics

**Document Version:** `4.2` *(Extended with read-only `NULL`/invalid-combo/duplicate preflight & rollback recovery in `v4.3/FINAL_V43_CHECK_CONSTRAINT_PREFLIGHT_AND_RECOVERY.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Critical SQL Three-Valued Logic Bug in v4.1

In PostgreSQL, a `CHECK` constraint rejects a row **only** when its expression evaluates to `FALSE` — it **accepts** both `TRUE` and `NULL`! In `v4.1`, `last_completed_step = 'requested'` evaluated to `NULL` if `last_completed_step` was `NULL`, allowing `CASE ... END` to return `NULL` and bypass the `CHECK` constraint unless column `NOT NULL` was already active.

---

## 2. Hardened `NULL`-Safe Column & `CHECK` Specification (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Planned for Phase B1)
-- Step 1: Column-level NOT NULL constraints (separate from CHECK)
ALTER TABLE private.identity_replacement_sagas
  ALTER COLUMN state SET NOT NULL,
  ALTER COLUMN last_completed_step SET NOT NULL,
  ALTER COLUMN old_auth_user_id SET NOT NULL,
  ALTER COLUMN generation SET NOT NULL,
  ALTER COLUMN idempotency_key SET NOT NULL;

-- Step 2: Add new NULL-safe constraint NOT VALID (keeps existing valid constraint active!)
ALTER TABLE private.identity_replacement_sagas
  ADD CONSTRAINT chk_saga_state_step_resume_valid_v42 CHECK (
    state IS NOT NULL
    AND last_completed_step IS NOT NULL
    AND COALESCE(
      CASE state
        WHEN 'requested' THEN
          COALESCE(last_completed_step = 'requested' AND resume_state IS NULL, FALSE)
        WHEN 'old_identity_locked' THEN
          COALESCE(last_completed_step = 'old_identity_locked' AND resume_state IS NULL, FALSE)
        WHEN 'old_email_release_pending' THEN
          COALESCE(last_completed_step = 'old_identity_locked' AND resume_state = 'old_email_release_pending', FALSE)
        WHEN 'old_email_released' THEN
          COALESCE(last_completed_step = 'old_email_released' AND resume_state IS NULL, FALSE)
        WHEN 'new_identity_creation_pending' THEN
          COALESCE(last_completed_step = 'old_email_released' AND resume_state = 'new_identity_creation_pending', FALSE)
        WHEN 'new_identity_created' THEN
          COALESCE(last_completed_step = 'new_identity_created' AND resume_state IS NULL, FALSE)
        WHEN 'database_rebind_pending' THEN
          COALESCE(last_completed_step = 'new_identity_created' AND resume_state = 'database_rebind_pending', FALSE)
        WHEN 'database_rebind_completed' THEN
          COALESCE(last_completed_step = 'database_rebind_completed' AND resume_state IS NULL, FALSE)
        WHEN 'email_dispatch_pending' THEN
          COALESCE(last_completed_step = 'database_rebind_completed' AND resume_state = 'email_dispatch_pending', FALSE)
        WHEN 'new_email_verification_pending' THEN
          COALESCE(last_completed_step = 'email_dispatched' AND resume_state IS NULL, FALSE)
        WHEN 'activation_pending' THEN
          COALESCE(last_completed_step = 'email_verified' AND resume_state IS NULL, FALSE)
        WHEN 'completed' THEN
          COALESCE(last_completed_step = 'completed' AND resume_state IS NULL, FALSE)
        WHEN 'permanently_failed' THEN
          COALESCE(last_completed_step = 'permanently_failed' AND resume_state IS NULL, FALSE)
        WHEN 'compensation_required' THEN
          COALESCE(last_completed_step = 'new_identity_created' AND resume_state = 'compensation_required', FALSE)
        WHEN 'recovery_required' THEN
          COALESCE(
            (last_completed_step = 'requested' AND resume_state = 'old_identity_lock_pending')
            OR (last_completed_step = 'old_identity_locked' AND resume_state = 'old_email_release_pending')
            OR (last_completed_step = 'old_email_released' AND resume_state = 'new_identity_creation_pending')
            OR (last_completed_step = 'new_identity_created' AND resume_state = 'database_rebind_pending')
            OR (last_completed_step = 'database_rebind_completed' AND resume_state = 'email_dispatch_pending'),
            FALSE
          )
        ELSE FALSE
      END,
      FALSE
    )
  ) NOT VALID;

-- Step 3: Validate existing rows BEFORE dropping prior constraint
ALTER TABLE private.identity_replacement_sagas
  VALIDATE CONSTRAINT chk_saga_state_step_resume_valid_v42;

-- Step 4: Swap safely inside migration transaction
ALTER TABLE private.identity_replacement_sagas
  DROP CONSTRAINT IF EXISTS chk_saga_state_step_resume_valid;
ALTER TABLE private.identity_replacement_sagas
  RENAME CONSTRAINT chk_saga_state_step_resume_valid_v42 TO chk_saga_state_step_resume_valid;
```
