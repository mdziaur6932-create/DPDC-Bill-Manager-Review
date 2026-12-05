# DPDC Bill Manager 2.0 — v3.9 Cross-Version Consistency Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## Symbol-by-Symbol Consistency Table (v3.6–v3.9)

| Symbol / Rule | Canonical Source | v3.6–v3.9 Consistency Status |
| :--- | :--- | :--- |
| **Saga States & Transitions** | `FINAL_V38_CANONICAL_SAGA_STATE_MACHINE.md` + `FINAL_V39_SAGA_TRANSACTION_BOUNDARY_AND_RECOVERY.md` | All 15 states (`requested` .. `permanently_failed`, including `email_dispatch_pending`) reconciled. |
| **Partial Unique Index (`uniq_active_identity_replacement`)** | `FINAL_V39_POSTGRESQL_INDEX_AND_SCHEMA_CORRECTIONS.md` | Standalone `CREATE UNIQUE INDEX ... WHERE state NOT IN ('completed', 'permanently_failed')` (v3.8 inline `UNIQUE ... WHERE` shorthand removed). |
| **`last_completed_step` & `resume_state`** | `FINAL_V39_SAGA_MIGRATION_AND_BACKFILL_SPEC.md` | Safe 4-step migration with deterministic backfill & fail-closed guard (never invents historical steps). |
| **Identity Generation & `new_auth_user_id` Escalation** | `FINAL_V39_CREDENTIAL_REISSUE_PARTIAL_FAILURE_MATRIX.md` | Confirmed HTTP 200 + clean DB rollback may reuse `new_auth_user_id`; uncertain DB or `auth_result_unknown` mandates new Identity Replacement Saga (`new_auth_user_id_2`). |
| **`rotation_pending`** | `FINAL_V31_CREDENTIAL_ROTATION_FAIL_CLOSED_CORRECTION.md` + `FINAL_V39_CREDENTIAL_REISSUE_PARTIAL_FAILURE_MATRIX.md` | Committed `TRUE` pre-Auth; stays `TRUE` on DB rollback; cleared only on atomic commit. |
| **`activation_token_hash`** | `FINAL_V35_PASSWORD_SETUP_AND_ACTIVATION_PROTOCOL.md` | Generation-bound `(new_auth_user_id, saga_id, generation)`, single-use `activation_token_used_at IS NULL`. |
| **Email Verification** | `FINAL_V38_AUTH_VERIFICATION_PROVIDER_DECISION.md` | `createUser({ email_confirm: false })` + explicit `resend`/`generateLink` (live Phase B1 gate); `email_confirmed_at IS NOT NULL` server-side. |
| **Recovery & Compensation** | `FINAL_V39_SAGA_TRANSACTION_BOUNDARY_AND_RECOVERY.md` | Subtransaction `BEGIN ... EXCEPTION` + TX 2 fallback records `recovery_required` durably after inner rollback. |
| **Terminal-State Rules** | `FINAL_V38_CANONICAL_SAGA_STATE_MACHINE.md` + `FINAL_V39_POSTGRESQL_INDEX_AND_SCHEMA_CORRECTIONS.md` | `completed` & `permanently_failed` are terminal; `old_auth_user_id` remains `is_permanently_revoked = TRUE` forever. |
| **Owner Authorization** | `FINAL_SECURITY_AND_RLS_SPECIFICATION.md` | `is_property_owner(property_id)` + `is_current_session_valid()` required at every privileged transition. |
| **Auth API / PostgreSQL Boundary** | `FINAL_V36`–`FINAL_V39` | Never described as one distributed atomic transaction. |
| **Auth Lookup RPC** | `FINAL_V39_AUTH_LOOKUP_RPC_FINAL_SECURITY_SPEC.md` | Returns UUID **only** when `match_count = 1`; `0` or `> 1` returns `NULL`; `GRANT EXECUTE TO service_role` only. |
