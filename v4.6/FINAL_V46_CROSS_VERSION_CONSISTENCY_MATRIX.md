# DPDC Bill Manager — v4.6 Cross-Version Consistency Matrix (`v2.2`–`v4.6`)

**Document Version:** `4.6` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Commit:** `535b46b3dcf2f7beb7eff5cb58fcc1bea2ee8367` (`v4.5`)  
**Scope:** Cross-version reconciliation from `v2.2` through `v4.6` inside `mdziaur6932-create/DPDC-Bill-Manager-Review`.

---

## 1. Purpose

This matrix tracks how `v4.6` preserves valid `v2.2`–`v4.5` security, database, and runtime invariants while superseding specific `v4.5` lease-deadline, completion-CAS, and PostgreSQL index-expression parsing defects.

---

## 2. Version-to-Version Reconciliation Matrix

| Domain / Invariant | `v2.2`–`v4.4` Baseline | `v4.5` Rule | `v4.6` Status & Canonical Rule |
|---|---|---|---|
| **Phase B1 Authorization** | NOT APPROVED | NOT APPROVED | **PRESERVED:** Phase B1 remains **NOT APPROVED**. |
| **Saga Active Partial Unique Index (`old_auth_user_id`)** | `v3.9`–`v4.4` non-terminal states uniqueness | `v4.5` structural `pg_catalog` check + naive char-counting paren stripper | **SUPERSEDED (Parser Only):** Naive char-counting paren stripper is rejected by `v4.6/FINAL_V46_POSTGRESQL_EXPRESSION_PARSER_AUDIT.md`. Structural `pg_catalog` proof (`indrelid`, `indnkeyatts = 1`, `indnatts = 1`, `attname = 'old_auth_user_id'`, `attnotnull = TRUE`) is preserved; normalized expression validation requires target-PostgreSQL `pg_get_expr()` verification. |
| **Webhook Lease Fencing (`lease_token`, `lease_generation`)** | `v4.4` 30s lease with `lease_owner_worker_id` | `v4.5` introduced `lease_token` (UUID) + monotonic `lease_generation` | **PRESERVED:** Per-acquisition `lease_token` and monotonic `lease_generation` are preserved. |
| **Webhook Lease Renewal Bound** | N/A | `v4.5` checked `now() < max_processing_deadline` and set `lease_expires_at = now() + INTERVAL '30 seconds'` (could overshoot deadline) | **SUPERSEDED:** `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md` mandates bounded renewal: `pg_catalog.least(pg_catalog.now() + INTERVAL '30 seconds', max_processing_deadline)` with `pg_catalog.now() < max_processing_deadline`. |
| **Webhook Completion CAS** | `v4.4` CAS on worker ID | `v4.5` 6-predicate CAS (omitted `now() <= max_processing_deadline`) | **SUPERSEDED:** `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md` mandates 7-predicate CAS adding `AND pg_catalog.now() <= max_processing_deadline`. |
| **Webhook Takeover / Reclamation** | `v4.4` expired lease takeover | `v4.5` takeover on expired `lease_expires_at` | **HARDENED:** `v4.6` explicitly allows takeover when either `lease_expires_at <= pg_catalog.now()` OR `max_processing_deadline <= pg_catalog.now()`, resetting `max_processing_deadline = pg_catalog.now() + INTERVAL '5 minutes'` for the new generation. |
| **TX B Transaction Atomicity & Exactly-Once Boundaries** | `v4.3`–`v4.4` durable receipt vs processing | `v4.5` TX B atomic commit / rollback | **HARDENED:** `v4.6/FINAL_V46_TRANSACTION_ATOMICITY_AND_CRASH_RECOVERY.md` classifies 4 distinct guarantee classes, mandates full DB rollback on CAS failure, and forbids blind retry when provider idempotency/reconciliation is unavailable. |
| **Deno Edge Runtime & WebCrypto HMAC** | `v4.3`–`v4.4` webhook verification | `v4.5` raw `Uint8Array` + `crypto.subtle` + constant-time compare | **PRESERVED & QUALIFIED:** `v4.6/FINAL_V46_DENO_WEBCRYPTO_COMPATIBILITY.md` preserves raw `Uint8Array` body, strict hex/base64 decoding, `-300s`/`+60s` timestamp window, and bounded `PREVIOUS_SECRET_EXPIRES_AT`, while marking all Edge Runtime behavior `LIVE VERIFICATION REQUIRED` / `NOT VERIFIED LIVE`. |
| **Security Test Matrix** | `v3.8`–`v4.4`: `T01`–`T350` (`0` executed) | `v4.5`: `T351`–`T366` (`0` executed) | **EXTENDED:** `v4.6/FINAL_V46_SECURITY_TEST_MATRIX.md` adds `T367`–`T384` (18 tests; cumulative `T01`–`T384`, **0 executed**, all `SPECIFICATION-ONLY — NOT EXECUTED`). |

---

## 3. Superseded `v4.5` Artifacts

The following `v4.5/` documents carry explicit supersession notices pointing to `v4.6/`:
1. `v4.5/FINAL_V45_WEBHOOK_LEASE_FENCING_SPEC.md` -> superseded on bounded renewal & 7-predicate completion CAS by `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md`.
2. `v4.5/FINAL_V45_POSTGRESQL_INDEX_EXPRESSION_VERIFICATION.md` -> superseded on naive char-counting paren stripper by `v4.6/FINAL_V46_POSTGRESQL_EXPRESSION_PARSER_AUDIT.md`.
3. `v4.5/FINAL_V45_PHASE_B1_APPROVAL_CHECKLIST.md` -> superseded as canonical pre-B1 checklist by `v4.6/FINAL_V46_PHASE_B1_APPROVAL_CHECKLIST.md` (`T01`–`T384`).
