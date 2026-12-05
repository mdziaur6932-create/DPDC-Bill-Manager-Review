# DPDC Bill Manager 2.0 — v3.8 Canonical Saga State Machine

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.8` (Documentation-Only Canonical Specification — Phase B1 NOT Approved)

---

## 1. Canonical `private.identity_replacement_sagas` Schema & Constraint

Reconciles v3.6 and v3.7 by adding **`email_dispatch_pending`** to the canonical `CHECK` constraint and adding **`last_completed_step`** and **`resume_state`** for deterministic crash recovery:

- `state TEXT NOT NULL CHECK (state IN ('requested','old_identity_locked','old_email_release_pending','old_email_released','new_identity_creation_pending','new_identity_created','database_rebind_pending','database_rebind_completed','email_dispatch_pending','new_email_verification_pending','activation_pending','completed','recovery_required','compensation_required','permanently_failed'))`
- `last_completed_step TEXT NOT NULL` (records last confirmed step before any timeout/crash; migrated per `FINAL_V39_SAGA_MIGRATION_AND_BACKFILL_SPEC.md`)
- `resume_state TEXT` (populated whenever `state = 'recovery_required'`, identifying the exact operation/step that recovery must resume)
- Standalone partial unique index (`FINAL_V39_POSTGRESQL_INDEX_AND_SCHEMA_CORRECTIONS.md`, **NOT EXECUTED**): `CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_identity_replacement ON private.identity_replacement_sagas(old_auth_user_id) WHERE state NOT IN ('completed', 'permanently_failed');` (prevents concurrent Owners from creating conflicting transitions).

---

## 2. State Classification & Resume Semantics

| Category | Canonical States | Meaning & Resume Behavior |
| :--- | :--- | :--- |
| **Pre-Auth / Lock** | `requested`, `old_identity_locked` | `old_auth_user_id` permanently revoked (`is_permanently_revoked = TRUE`). Retryable by Owner. |
| **External Auth Ops** | `old_email_release_pending`, `old_email_released`, `new_identity_creation_pending`, `new_identity_created` | Timeout/uncertain error moves to `recovery_required` with `resume_state = 'inspect_old_email_release'` or `'correlate_new_auth_user'`. Never auto-taken over. |
| **DB Rebind** | `database_rebind_pending`, `database_rebind_completed` | Inner subtransaction rolls back all partial writes on error; outer PL/pgSQL `EXCEPTION` block (plus TX 2 fallback) durably records `recovery_required` (`last_completed_step = 'new_identity_created'`, `resume_state = 'database_rebind_pending'`; `FINAL_V39_SAGA_TRANSACTION_BOUNDARY_AND_RECOVERY.md`). |
| **Email & Activation** | `email_dispatch_pending`, `new_email_verification_pending`, `activation_pending` | Email failure moves to `recovery_required` (`resume_state = 'email_dispatch_pending'`); retries resend email only, never `createUser()`. |
| **Recovery** | `recovery_required` | Holds `last_completed_step` + `resume_state`; requires explicit Owner authorization (`is_property_owner` + `FOR UPDATE`). |
| **Compensation** | `compensation_required` | Pre-rebind abort (`deleteUser(new_auth_user_id)`). Failure moves to `permanently_failed`. |
| **Terminal** | `completed`, `permanently_failed` | No further transitions permitted; any transition out of terminal states is **INVALID** and rejected by DB trigger/CAS. |

### Invalid Transitions (Explicitly Blocked)
- Skipping `old_identity_locked` before `old_email_release_pending`.
- Entering `new_identity_creation_pending` while `new_auth_user_id IS NOT NULL`.
- Entering `email_dispatch_pending` or `activation_pending` before `database_rebind_completed`.
- Transitioning out of `completed` or `permanently_failed`.
- Automatic background transition out of `recovery_required` without Owner authorization.
