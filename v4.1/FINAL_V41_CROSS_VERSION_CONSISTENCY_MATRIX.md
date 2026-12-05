# DPDC Bill Manager 2.0 — v4.1 Cross-Version Consistency Matrix (`v2.2`–`v4.1`)

**Document Version:** `4.1` (Documentation-Only Audit — Phase B1 NOT Approved)

---

| Topic | Previous Decision (`v2.2`–`v4.0`) | Authoritative `v4.1` Decision | Superseded |
| :--- | :--- | :--- | :--- |
| **Email Dispatch Evidence** | `v4.0` inferred `'email_dispatched'` from `database_rebind_completed` (`T257`). | Requires `provider_accepted` evidence in `private.identity_replacement_email_dispatches`; else `recovery_required` (`resume_state = 'email_dispatch_pending'`). | `v4.0` `FINAL_V40_SAGA_MIGRATION_EVIDENCE_SPEC.md` (`new_email_verification_pending` / `T257`) |
| **`recovery_required` `resume_state` Set** | `v4.0` used `old_identity_locked` in evidence spec vs 4-value list in state spec. | Standardized 5-value set: `old_identity_lock_pending`, `old_email_release_pending`, `new_identity_creation_pending`, `database_rebind_pending`, `email_dispatch_pending`. | `v4.0` `FINAL_V40_SAGA_MIGRATION_EVIDENCE_SPEC.md` (`old_identity_locked` row) |
| **`private` Schema & RLS Privileges** | `v4.0` revoked `private` without full RLS/trigger dependency matrix. | Verified zero RLS/Storage policies call `private.*` directly (all helpers live in `public` as `postgres` `SECURITY DEFINER`); `REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated` is safe. | Extends `v4.0` `FINAL_V40_AUTH_LOOKUP_PRIVILEGE_AUDIT.md` |
| **Partial Unique Index Validation** | `v4.0` used `ILIKE` substring checks on `pg_get_indexdef` / `pg_get_expr`. | Exact `indrelid`, `indnatts = 1`, `pg_attribute.attname = 'old_auth_user_id'`, `attnotnull = TRUE`, `indisunique`, `indisvalid`, `indisready`, exact `pg_get_expr`. | `v4.0` `FINAL_V40_POSTGRESQL_INDEX_VALIDATION_SPEC.md` |
| **Complete 15-State `CHECK` Constraint** | `v4.0` stated only 2 partial `CHECK` conditions. | Single `chk_saga_state_step_resume_valid` `CHECK` enforcing all 15 `(state, last_completed_step, resume_state)` combinations. | `v4.0` `FINAL_V40_SAGA_STATE_AND_BACKFILL_SPEC.md` (partial `CHECK`) |
| **Credential Recovery & `rotation_pending`** | `v3.9`–`v4.0` rules reconciled across all 8 cases. | Zero path clears `rotation_pending` without verified completion; Auth + DB never one atomic TX. | Consistent with `v3.9`–`v4.0` |
