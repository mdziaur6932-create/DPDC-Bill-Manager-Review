# DPDC Bill Manager 2.0 — v4.0 Saga State & Backfill Specification

**Document Version:** `4.0` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Exact `last_completed_step` and `resume_state` Invariants

| Canonical `state` | `last_completed_step` (Always `NOT NULL`) | `resume_state` Requirement |
| :--- | :--- | :--- |
| `requested` | `'requested'` | **`MUST BE NULL`** |
| `old_identity_locked` | `'old_identity_locked'` | **`MUST BE NULL`** |
| `old_email_release_pending` | `'old_identity_locked'` | `'old_email_release_pending'` *(in-flight checkpoint)* |
| `old_email_released` | `'old_email_released'` | **`MUST BE NULL`** |
| `new_identity_creation_pending` | `'old_email_released'` | `'new_identity_creation_pending'` *(in-flight checkpoint)* |
| `new_identity_created` | `'new_identity_created'` | **`MUST BE NULL`** |
| `database_rebind_pending` | `'new_identity_created'` | `'database_rebind_pending'` *(in-flight checkpoint)* |
| `database_rebind_completed` | `'database_rebind_completed'` | **`MUST BE NULL`** |
| `email_dispatch_pending` | `'database_rebind_completed'` | `'email_dispatch_pending'` *(in-flight checkpoint)* |
| `new_email_verification_pending` | `'email_dispatched'` | **`MUST BE NULL`** |
| `activation_pending` | `'email_verified'` | **`MUST BE NULL`** |
| `completed` | `'completed'` | **`MUST BE NULL`** |
| `recovery_required` | Exact verified step | **`MUST BE NOT NULL`** (`'old_identity_lock_pending'`, `'old_email_release_pending'`, `'new_identity_creation_pending'`, `'database_rebind_pending'`, or `'email_dispatch_pending'`; enforced by `chk_saga_state_step_resume_valid` in `v4.1/FINAL_V41_COMPLETE_SAGA_CHECK_CONSTRAINT_SPEC.md`) |
| `compensation_required` | `'new_identity_created'` | `'compensation_required'` |
| `permanently_failed` | `'permanently_failed'` | **`MUST BE NULL`** |

## 2. Partially Populated Rows, Idempotency & Deployment Order
- Partially populated rows (e.g., `last_completed_step IS NOT NULL` with wrong `resume_state`) are validated against `FINAL_V40_SAGA_MIGRATION_EVIDENCE_SPEC.md` and a DB `CHECK` constraint enforcing `(state <> 'recovery_required' OR resume_state IS NOT NULL)` and `(state NOT IN ('completed','permanently_failed') OR resume_state IS NULL)`.
- Migration is idempotent (`ADD COLUMN IF NOT EXISTS`, evidence-gated `UPDATE`, `SET NOT NULL` only after zero unverified rows).
- Deploy DB migration **before** updated Edge Functions; never silently convert ambiguous rows into `completed`.
