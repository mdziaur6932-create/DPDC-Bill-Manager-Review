# DPDC Bill Manager 2.0 — v4.1 Canonical Saga Recovery State Matrix

**Document Version:** `4.1` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Resolving the v4.0 `resume_state` Contradiction

v4.0 `FINAL_V40_SAGA_MIGRATION_EVIDENCE_SPEC.md` used `resume_state = 'old_identity_locked'` when `old_identity_locked` evidence was missing, whereas `FINAL_V40_SAGA_STATE_AND_BACKFILL_SPEC.md` excluded it.

**Canonical v4.1 Rule:** `recovery_required` permits **exactly these 5 `resume_state` checkpoints**:
1. `'old_identity_lock_pending'` (replaces `'old_identity_locked'` as a recovery checkpoint)
2. `'old_email_release_pending'`
3. `'new_identity_creation_pending'`
4. `'database_rebind_pending'`
5. `'email_dispatch_pending'`

---

## 2. Recovery Transition Specification

| `last_completed_step` (Verified) | `resume_state` | Required Evidence | Allowed Next Transition | Invalid Combination (Rejected) |
| :--- | :--- | :--- | :--- | :--- |
| `'requested'` | `'old_identity_lock_pending'` | Saga row exists; lock missing/unverified | `-> old_identity_locked` | `resume_state = 'old_email_release_pending'` without lock evidence |
| `'old_identity_locked'` | `'old_email_release_pending'` | `user_session_controls` has `is_permanently_revoked = TRUE AND rotation_pending = TRUE` | `-> old_email_released` | Advancing without `is_permanently_revoked = TRUE` |
| `'old_email_released'` | `'new_identity_creation_pending'` | Lock evidence + `auth.users(old)` email `revoked+%@invalid.local` & `banned_until IS NOT NULL` | `-> new_identity_created` | Calling `createUser()` while `old` still holds `tenantGmail` |
| `'new_identity_created'` | `'database_rebind_pending'` | `new_auth_user_id IS NOT NULL` + `auth.users(new)` `dpdc_saga_id = saga.id` | `-> database_rebind_completed` | Rebinding without verified `new_auth_user_id` |
| `'database_rebind_completed'` | `'email_dispatch_pending'` | `tenancies.tenant_user_id = new` + `property_memberships.user_id = new` | `-> new_email_verification_pending` | Fabricating `'email_dispatched'` without `provider_accepted` |
