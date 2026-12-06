# DPDC Bill Manager — v4.7 Executive Audit: PostgreSQL Clock Semantics, SQL Syntax & 8-Condition CAS

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Review Repository:** `https://github.com/mdziaur6932-create/DPDC-Bill-Manager-Review` (`main`)  
**Required Parent Commit (`v4.6`):** `04513236281b6c0bbaf483732df56b5a6980ef69`  
**Main Application Project:** `D:\All APK\DPDC` *(Untouched — Strictly Documentation-Only Audit)*  
**Phase B1 Status:** **NOT APPROVED**

---

## 1. Summary of v4.7 Corrections

1. **PostgreSQL `LEAST(...)` SQL Syntax (`FINAL_V47_POSTGRESQL_LEAST_SYNTAX_CORRECTION.md`):** Removed all invalid schema-qualified `pg_catalog.least(...)` references from `v4.6` SQL examples and replaced them with valid PostgreSQL `LEAST(expression_1, expression_2)` syntax, while retaining `pg_catalog.` schema qualification for ordinary functions such as `pg_catalog.clock_timestamp()` and `pg_catalog.gen_random_uuid()`.
2. **Wall-Clock `pg_catalog.clock_timestamp()` Policy (`FINAL_V47_CLOCK_TIMESTAMP_AND_LEASE_SEMANTICS.md`):** Replaced `pg_catalog.now()` (`transaction_timestamp()`) in all lease-critical SQL (acquisition, renewal, expiry, `max_processing_deadline`, completion CAS, and takeover) with a single captured wall-clock timestamp `v_now := pg_catalog.clock_timestamp()` per operation/statement so long-running transactions cannot evaluate stale transaction-start timestamps after real lease expiry.
3. **8-Condition Completion CAS (`FINAL_V47_EIGHT_CONDITION_COMPLETION_CAS.md`):** Corrected the `v4.6` "7-predicate Completion CAS" miscount to **8-condition Completion CAS**, keeping all 8 conditions mandatory (`provider_name`, `provider_event_id`, `processing_state`, `lease_token`, `lease_generation`, `lease_owner_worker_id`, `lease_expires_at`, `max_processing_deadline`).
4. **Concurrency, Row Locking & Isolation Audit (`FINAL_V47_CONCURRENCY_AND_ROW_LOCKING_AUDIT.md`):** Documented the full Worker A vs. Worker B lifecycle under PostgreSQL row-level locking (`RowExclusiveLock` / `FOR UPDATE`) and transaction isolation (`READ COMMITTED`, `REPEATABLE READ`, `SERIALIZABLE`), proving how row locks + single-read `clock_timestamp()` + 8-condition CAS prevent stale domain commits without overclaiming cross-service guarantees.
5. **Tests (`T385`–`T402`):** Added 18 new specification-only tests (`T385`–`T402`, cumulative `T01`–`T402`, **0 executed**, all **`SPECIFICATION-ONLY — NOT EXECUTED`**).

**Phase B1 remains NOT APPROVED.**
