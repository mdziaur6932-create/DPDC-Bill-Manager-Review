# DPDC Bill Manager — v4.7 Security Test Matrix (`T385`–`T402`)

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Baseline:** `v4.6/FINAL_V46_SECURITY_TEST_MATRIX.md` (`T01`–`T384`, **0 executed**)  
**Scope:** 18 new specification-only verification tests (`T385`–`T402`) covering PostgreSQL `LEAST(...)` syntax, `clock_timestamp()` vs `now()`, 8-Condition Completion CAS, long-running TX B expiry, row-lock serialization, and transaction isolation.

> **EXECUTION STATUS NOTICE:** Every test in this matrix (`T385`–`T402`, as well as inherited `T01`–`T384`) is **SPECIFICATION-ONLY — NOT EXECUTED**. Zero tests have been executed against live Supabase, PostgreSQL, Deno Edge Runtime, or any email provider.

---

## 1. New v4.7 Security & Reliability Tests (`T385`–`T402`)

| Test ID | Category | Scenario & Expected Result | Status |
|---|---|---|---|
| **T385** | `LEAST` SQL Syntax | **Valid PostgreSQL `LEAST` syntax:** Execute bounded renewal SQL using `LEAST(ts.now_ts + INTERVAL '30 seconds', w.max_processing_deadline)`. Assert SQL parses and executes without syntax error on target PostgreSQL. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T386** | `LEAST` SQL Syntax | **Rejection of schema-qualified `pg_catalog.least()`:** Attempt to parse/execute `pg_catalog.least(a, b)` on PostgreSQL. Assert PostgreSQL rejects it as invalid function/syntax, confirming `v4.6` correction is mandatory. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T387** | Long-Running TX | **Long transaction crossing lease expiry:** Worker A begins TX B at `T0 + 25s` (before `T0 + 30s` expiry), sleeps/works until wall-clock `T0 + 35s`, then executes 8-Condition Completion CAS using `pg_catalog.clock_timestamp()`. Assert CAS evaluates `lease_expires_at > ts.now_ts` as `FALSE`, updates `0` rows, and rolls back TX B. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T388** | Clock Semantics | **`now()` vs `clock_timestamp()` divergence:** Inside a single transaction paused for `2s`, compare `pg_catalog.now()` (`transaction_timestamp()`) against `pg_catalog.clock_timestamp()`. Assert `now()` stays frozen at TX start while `clock_timestamp()` advances by `>= 2s`, proving `now()` is unsafe for wall-clock lease enforcement. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T389** | Bounded Renewal | **Renewal immediately before deadline:** Worker holds lease with `max_processing_deadline = ts.now_ts + 5s`. Renewal executes `LEAST(ts.now_ts + INTERVAL '30 seconds', w.max_processing_deadline)`. Assert `ts.now_ts < max_processing_deadline` passes and `lease_expires_at` is clamped to exact `max_processing_deadline`. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T390** | Bounded Renewal | **Renewal at exact deadline:** Worker attempts renewal when `pg_catalog.clock_timestamp() == max_processing_deadline` (or `>`). Assert `ts.now_ts < w.max_processing_deadline` evaluates `FALSE` and `0` rows are updated. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T391** | Completion CAS | **Completion after deadline:** Worker A holds matching `lease_token`, `lease_generation`, and `lease_owner_worker_id`, but `pg_catalog.clock_timestamp() > max_processing_deadline`. Assert Condition 8 (`ts.now_ts <= w.max_processing_deadline`) fails, `0` rows updated, TX B rolls back. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T392** | Concurrency | **Concurrent takeover vs completion:** Worker A's CAS and Worker B's takeover `UPDATE` execute concurrently right around `T0 + 30s`. Assert PostgreSQL row lock serializes them so at most one succeeds and the loser updates `0` rows. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T393** | Stale Worker | **Worker A stale completion after Worker B takeover:** Worker B commits takeover (`lease_generation = 2`, new `lease_token = T2`). Worker A then runs 8-Condition Completion CAS with `(gen=1, token=T1)`. Assert `0` rows updated and Worker A's TX B rolls back completely. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T394** | Row Locking | **Row-lock serialization:** Session 1 holds uncommitted `UPDATE` on `(provider, event_id)`; Session 2 runs takeover/CAS `UPDATE` on same row. Assert Session 2 blocks until Session 1 commits/rolls back, then re-evaluates `WHERE` against committed state. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T395** | TX B Atomicity | **CAS failure rollback:** Worker A inserts audit/dispatch rows in TX B, then 8-Condition Completion CAS affects `0` rows and raises `SQLSTATE 'P0001'`. Assert all prior TX B inserts/updates are rolled back. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T396** | Clock Capture | **Single-captured `clock_timestamp()` vs repeated reads:** Renewal/CAS captures `WITH ts AS (SELECT pg_catalog.clock_timestamp() AS now_ts)` once. Assert `updated_at`, `lease_expires_at` calculation, and `WHERE` comparisons all use the identical `ts.now_ts` instant with zero microsecond skew. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T397** | Lease Takeover | **Lease generation reset & new deadline:** Worker B takes over expired generation 1. Assert `lease_generation = 2`, fresh `lease_token` (`!= T1`), `lease_expires_at = ts.now_ts + INTERVAL '30 seconds'`, and `max_processing_deadline = ts.now_ts + INTERVAL '5 minutes'`. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T398** | Concurrency | **Concurrent renewal attempts:** Same worker (or two workers with same token) fires two concurrent renewal `UPDATE`s. Assert row lock serializes them, `lease_generation` remains unchanged, and neither extends past `max_processing_deadline`. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T399** | Isolation (`RC`) | **`READ COMMITTED` re-fetch behavior:** Under `READ COMMITTED`, Worker A's CAS waits on Worker B's takeover lock, then re-fetches Worker B's committed row (`T2`, `gen=2`) and updates `0` rows. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T400** | Isolation (`RR`/`SER`) | **`REPEATABLE READ` / `SERIALIZABLE` serialization failure:** Under `REPEATABLE READ` or `SERIALIZABLE`, Worker B commits takeover after Worker A's snapshot began; Worker A's CAS `UPDATE` aborts with `SQLSTATE 40001` and rolls back TX B. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T401** | Completion CAS | **All 8 conditions mandatory:** Mutate any single one of the 8 CAS conditions (`provider_name`, `provider_event_id`, `processing_state`, `lease_token`, `lease_generation`, `lease_owner_worker_id`, `lease_expires_at > ts.now_ts`, `ts.now_ts <= max_processing_deadline`) to mismatch. Assert `0` rows updated for each of the 8 single-condition mutations. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T402** | State Consistency | **Canonical `'succeeded'` state:** Successful 8-Condition Completion CAS sets `processing_state = 'succeeded'` and clears `lease_token`, `lease_owner_worker_id`, `lease_expires_at`, and `max_processing_deadline` to `NULL`, satisfying table `CHECK` constraints. | **SPECIFICATION-ONLY — NOT EXECUTED** |

---

## 2. Cumulative Test Accounting

- `v2.2`–`v4.4`: `T01`–`T350` (**0 executed**)
- `v4.5`: `T351`–`T366` (**0 executed**)
- `v4.6`: `T367`–`T384` (**0 executed**)
- `v4.7`: `T385`–`T402` (**0 executed**)
- **Total Specification-Only Tests:** `402` (`T01`–`T402`) — **0 executed**.
