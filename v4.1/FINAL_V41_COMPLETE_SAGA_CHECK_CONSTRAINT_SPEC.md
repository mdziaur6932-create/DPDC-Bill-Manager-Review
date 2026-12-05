# DPDC Bill Manager 2.0 — v4.1 Complete 15-State Saga CHECK Constraint Spec

**Document Version:** `4.1` *(Superseded on `NULL` three-valued logic & zero-gap `NOT VALID`/`VALIDATE` swap by authoritative `v4.2/FINAL_V42_CHECK_CONSTRAINT_NULL_SEMANTICS.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Complete State-to-Field Validation Matrix (All 15 Canonical States)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Planned for Phase B1)
ALTER TABLE private.identity_replacement_sagas
  DROP CONSTRAINT IF EXISTS chk_saga_state_step_resume_valid,
  ADD CONSTRAINT chk_saga_state_step_resume_valid CHECK (
    CASE state
      WHEN 'requested' THEN
        last_completed_step = 'requested' AND resume_state IS NULL
      WHEN 'old_identity_locked' THEN
        last_completed_step = 'old_identity_locked' AND resume_state IS NULL
      WHEN 'old_email_release_pending' THEN
        last_completed_step = 'old_identity_locked' AND resume_state = 'old_email_release_pending'
      WHEN 'old_email_released' THEN
        last_completed_step = 'old_email_released' AND resume_state IS NULL
      WHEN 'new_identity_creation_pending' THEN
        last_completed_step = 'old_email_released' AND resume_state = 'new_identity_creation_pending'
      WHEN 'new_identity_created' THEN
        last_completed_step = 'new_identity_created' AND resume_state IS NULL
      WHEN 'database_rebind_pending' THEN
        last_completed_step = 'new_identity_created' AND resume_state = 'database_rebind_pending'
      WHEN 'database_rebind_completed' THEN
        last_completed_step = 'database_rebind_completed' AND resume_state IS NULL
      WHEN 'email_dispatch_pending' THEN
        last_completed_step = 'database_rebind_completed' AND resume_state = 'email_dispatch_pending'
      WHEN 'new_email_verification_pending' THEN
        last_completed_step = 'email_dispatched' AND resume_state IS NULL
      WHEN 'activation_pending' THEN
        last_completed_step = 'email_verified' AND resume_state IS NULL
      WHEN 'completed' THEN
        last_completed_step = 'completed' AND resume_state IS NULL
      WHEN 'permanently_failed' THEN
        last_completed_step = 'permanently_failed' AND resume_state IS NULL
      WHEN 'compensation_required' THEN
        last_completed_step = 'new_identity_created' AND resume_state = 'compensation_required'
      WHEN 'recovery_required' THEN
        (last_completed_step = 'requested' AND resume_state = 'old_identity_lock_pending')
        OR (last_completed_step = 'old_identity_locked' AND resume_state = 'old_email_release_pending')
        OR (last_completed_step = 'old_email_released' AND resume_state = 'new_identity_creation_pending')
        OR (last_completed_step = 'new_identity_created' AND resume_state = 'database_rebind_pending')
        OR (last_completed_step = 'database_rebind_completed' AND resume_state = 'email_dispatch_pending')
      ELSE FALSE
    END
  );
```

- **Enforces:** Every valid canonical `state`, exact paired `last_completed_step`, exact `resume_state` `NULL`/`NOT NULL` rule, exact 5 `recovery_required` checkpoints, exact `compensation_required` checkpoint, and terminal-state non-resumability (`completed`, `permanently_failed`).
