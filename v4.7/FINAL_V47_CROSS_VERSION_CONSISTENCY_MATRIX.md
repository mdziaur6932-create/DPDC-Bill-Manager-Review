# DPDC Bill Manager — v4.7 Cross-Version Consistency Matrix (`v2.2`–`v4.7`)

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Commit (`v4.6`):** `04513236281b6c0bbaf483732df56b5a6980ef69`  
**Scope:** Cross-version reconciliation from `v2.2` through `v4.7` inside `mdziaur6932-create/DPDC-Bill-Manager-Review`.

---

## 1. Repository Audit Search Summary (`v2.2`–`v4.6`)

A repository-wide search across `v2.2`–`v4.6` for `pg_catalog.least`, `now()` in lease-critical SQL, `transaction_timestamp()`, `clock_timestamp()`, `7-predicate` / `8-condition`, and prior renewal/CAS examples established:
- `pg_catalog.least(` appeared in `v4.5/FINAL_V45_WEBHOOK_LEASE_FENCING_SPEC.md` (supersession notice) and `v4.6/` (`EXECUTIVE_AUDIT`, `LEASE_DEADLINE_AND_FENCING_CORRECTIONS`, `CROSS_VERSION_CONSISTENCY_MATRIX`, `SECURITY_TEST_MATRIX`, `REMAINING_RISKS_AND_LIVE_GATES`, `PHASE_B1_APPROVAL_CHECKLIST`).
- `now()` / `pg_catalog.now()` appeared in lease-critical SQL in `v4.5/` (`FINAL_V45_WEBHOOK_LEASE_FENCING_SPEC.md`, `FINAL_V45_EXECUTIVE_AUDIT.md`, `FINAL_V45_CROSS_VERSION_CONSISTENCY_MATRIX.md`, `FINAL_V45_SECURITY_TEST_MATRIX.md`) and `v4.6/` (`FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md`, `FINAL_V46_TRANSACTION_ATOMICITY_AND_CRASH_RECOVERY.md`, `FINAL_V46_SECURITY_TEST_MATRIX.md`, `FINAL_V46_REMAINING_RISKS_AND_LIVE_GATES.md`, `FINAL_V46_PHASE_B1_APPROVAL_CHECKLIST.md`, `FINAL_V46_CROSS_VERSION_CONSISTENCY_MATRIX.md`, `FINAL_V46_EXECUTIVE_AUDIT.md`).
- `clock_timestamp()` and `transaction_timestamp()` did not appear in `v2.2`–`v4.6` prior to `v4.7`.
- `7-predicate` appeared in `v4.6/` (`EXECUTIVE_AUDIT`, `LEASE_DEADLINE_AND_FENCING_CORRECTIONS`, `TRANSACTION_ATOMICITY_AND_CRASH_RECOVERY`, `CROSS_VERSION_CONSISTENCY_MATRIX`, `SECURITY_TEST_MATRIX`, `REMAINING_RISKS_AND_LIVE_GATES`, `PHASE_B1_APPROVAL_CHECKLIST`) and `v4.5/FINAL_V45_WEBHOOK_LEASE_FENCING_SPEC.md` (supersession notice).

---

## 2. Version-to-Version Reconciliation Matrix

| Domain / Invariant | `v2.2`–`v4.5` Baseline | `v4.6` Rule | `v4.7` Status & Canonical Rule |
|---|---|---|---|
| **Phase B1 Authorization** | NOT APPROVED | NOT APPROVED | **PRESERVED:** Phase B1 remains **NOT APPROVED**. |
| **Bounded Renewal `LEAST` Syntax** | `v4.5` unbounded `now() + 30s` | `v4.6` used invalid `pg_catalog.least(...)` | **SUPERSEDED:** `v4.7/FINAL_V47_POSTGRESQL_LEAST_SYNTAX_CORRECTION.md` mandates valid unqualified `LEAST(expression_1, expression_2)` while keeping `pg_catalog.` on ordinary functions (`pg_catalog.clock_timestamp()`, `pg_catalog.gen_random_uuid()`). |
| **Lease Clock Source (`now()` vs `clock_timestamp()`)** | `v4.4`–`v4.5` used `now()` / `pg_catalog.now()` | `v4.6` used `pg_catalog.now()` (`transaction_timestamp()`) | **SUPERSEDED:** `v4.7/FINAL_V47_CLOCK_TIMESTAMP_AND_LEASE_SEMANTICS.md` mandates `pg_catalog.clock_timestamp()` captured **once** per operation (`WITH ts AS (SELECT pg_catalog.clock_timestamp() AS now_ts)`) for acquisition, renewal, expiry, `max_processing_deadline`, completion CAS, and takeover. |
| **Completion CAS Naming & Conditions** | `v4.4` worker-ID CAS; `v4.5` 6-predicate CAS | `v4.6` listed 8 `WHERE` conditions but mislabelled it "7-predicate Completion CAS" | **SUPERSEDED:** `v4.7/FINAL_V47_EIGHT_CONDITION_COMPLETION_CAS.md` standardizes **8-Condition Completion CAS**, keeping all 8 conditions mandatory with `clock_timestamp()`. |
| **Concurrency, Row Locking & Isolation** | `v4.5` `FOR UPDATE` / CAS rollback | `v4.6` TX B rollback on CAS failure | **HARDENED:** `v4.7/FINAL_V47_CONCURRENCY_AND_ROW_LOCKING_AUDIT.md` proves Worker A vs. Worker B serialization under `READ COMMITTED` re-fetch and `REPEATABLE READ` / `SERIALIZABLE` (`40001`), without overclaiming remote external rollback. |
| **PostgreSQL Index Expression Parser** | `v4.5` naive char-counting paren stripper | `v4.6` rejected naive stripper; separated `pg_catalog` proof from target-PG `pg_get_expr()` | **PRESERVED:** `v4.6/FINAL_V46_POSTGRESQL_EXPRESSION_PARSER_AUDIT.md` remains canonical. |
| **Deno WebCrypto HMAC Contract** | `v4.3`–`v4.5` raw `Uint8Array` + `crypto.subtle` | `v4.6` preserved with `NOT VERIFIED LIVE` | **PRESERVED:** `v4.6/FINAL_V46_DENO_WEBCRYPTO_COMPATIBILITY.md` remains canonical (`LIVE VERIFICATION REQUIRED`). |
| **Security Test Matrix** | `T01`–`T366` (`0` executed) | `T367`–`T384` (`0` executed) | **EXTENDED:** `v4.7/FINAL_V47_SECURITY_TEST_MATRIX.md` adds `T385`–`T402` (18 tests; cumulative `T01`–`T402`, **0 executed**, all `SPECIFICATION-ONLY — NOT EXECUTED`). |

---

## 3. Superseded `v4.6` Documents Updated

1. `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md` — supersession notice for `pg_catalog.least`, `pg_catalog.now()` in lease SQL, and "7-predicate" naming.
2. `v4.6/FINAL_V46_EXECUTIVE_AUDIT.md` — supersession notice pointing to `v4.7/`.
3. `v4.6/FINAL_V46_TRANSACTION_ATOMICITY_AND_CRASH_RECOVERY.md` — supersession notice for `now()` and "7-predicate CAS" references.
4. `v4.6/FINAL_V46_PHASE_B1_APPROVAL_CHECKLIST.md` — updated to reference `v4.7` (`T01`–`T402`, canonical checklist `v4.7/FINAL_V47_PHASE_B1_APPROVAL_CHECKLIST.md`).
