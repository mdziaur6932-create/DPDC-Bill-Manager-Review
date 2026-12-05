# DPDC Bill Manager 2.0 — v3.9 Saga Migration & Backfill Specification

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` *(Superseded by authoritative `v4.0/FINAL_V40_SAGA_MIGRATION_EVIDENCE_SPEC.md` and `v4.0/FINAL_V40_SAGA_STATE_AND_BACKFILL_SPEC.md` requiring verifiable DB/Auth evidence rather than state-only inference — **NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Safe Migration & Backfill Rules for `last_completed_step` & `resume_state`

Adding `last_completed_step TEXT NOT NULL` and `resume_state TEXT` to an existing `private.identity_replacement_sagas` table must **never** invent historical step values or blindly apply a fake default to ambiguous rows.

### Specification-Only Migration SQL (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Planned for Phase B1)
-- Step 1: Add columns nullable first (idempotent)
ALTER TABLE private.identity_replacement_sagas
  ADD COLUMN IF NOT EXISTS last_completed_step TEXT,
  ADD COLUMN IF NOT EXISTS resume_state TEXT;

-- Step 2: Deterministic backfill for unambiguous states only
UPDATE private.identity_replacement_sagas
SET last_completed_step = CASE state
    WHEN 'requested' THEN 'requested'
    WHEN 'old_identity_locked' THEN 'old_identity_locked'
    WHEN 'old_email_release_pending' THEN 'old_identity_locked'
    WHEN 'old_email_released' THEN 'old_email_released'
    WHEN 'new_identity_creation_pending' THEN 'old_email_released'
    WHEN 'new_identity_created' THEN 'new_identity_created'
    WHEN 'database_rebind_pending' THEN 'new_identity_created'
    WHEN 'database_rebind_completed' THEN 'database_rebind_completed'
    WHEN 'email_dispatch_pending' THEN 'database_rebind_completed'
    WHEN 'new_email_verification_pending' THEN 'email_dispatched'
    WHEN 'activation_pending' THEN 'email_verified'
    WHEN 'completed' THEN 'completed'
    WHEN 'compensation_required' THEN 'new_identity_created'
    WHEN 'permanently_failed' THEN 'permanently_failed'
    ELSE NULL
  END,
  resume_state = CASE
    WHEN state = 'recovery_required' THEN NULL -- must be reconciled below
    WHEN state IN ('old_email_release_pending','new_identity_creation_pending','database_rebind_pending','email_dispatch_pending') THEN state
    ELSE resume_state
  END
WHERE last_completed_step IS NULL;

-- Step 3: Fail-closed guard for ambiguous / recovery_required / unknown historical rows
DO $$
DECLARE
  v_ambiguous_count INTEGER;
BEGIN
  SELECT pg_catalog.count(*) INTO v_ambiguous_count
  FROM private.identity_replacement_sagas
  WHERE last_completed_step IS NULL
     OR (state = 'recovery_required' AND resume_state IS NULL);

  IF v_ambiguous_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted (fail-closed): % saga row(s) require manual reconciliation before enforcing NOT NULL', v_ambiguous_count;
  END IF;
END $$;

-- Step 4: Enforce NOT NULL only after 100% deterministic coverage is verified
ALTER TABLE private.identity_replacement_sagas
  ALTER COLUMN last_completed_step SET NOT NULL;
```

---

## 2. Deployment Order, Idempotency & Rollback Limitations

- **Deployment Order:** Deploy DB migration (`006`+) **before** deploying updated Edge Functions that require `last_completed_step` and `resume_state`. During rolling deploy, new Saga inserts explicitly populate `last_completed_step`.
- **Idempotency:** `ADD COLUMN IF NOT EXISTS` and `WHERE last_completed_step IS NULL` allow safe re-runs.
- **Ambiguous Historical Rows:** Any `recovery_required` or unknown-state row without a provable `last_completed_step` / `resume_state` halts the migration (`RAISE EXCEPTION`) for manual DBA/Owner inspection (checking `new_auth_user_id` and `tenancies.tenant_user_id`).
- **Rollback Limitation:** Dropping `last_completed_step` / `resume_state` discards crash-resume granularity; always take a DB snapshot before running migrations.
