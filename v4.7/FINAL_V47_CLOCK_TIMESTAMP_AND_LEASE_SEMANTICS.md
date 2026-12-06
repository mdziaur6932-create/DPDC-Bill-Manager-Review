# DPDC Bill Manager — v4.7 `clock_timestamp()` & Lease Clock Semantics

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Baseline:** `v4.6` (`04513236281b6c0bbaf483732df56b5a6980ef69`)

---

## 1. The PostgreSQL `now()` / `transaction_timestamp()` Defect

In PostgreSQL, `now()` is an alias for `transaction_timestamp()`, which returns the **start time of the current transaction** and remains **frozen** for the entire duration of that transaction.

In `v4.6`, lease acquisition, renewal, expiry, `max_processing_deadline`, completion CAS, and takeover all used `pg_catalog.now()`. That creates a critical safety defect for long-running transactions:
- Suppose Worker A begins **TX B** at `T = 00:00:25` (before its `00:00:30` lease expiry).
- TX B spends 10 seconds executing domain/audit work, reaching wall-clock `T = 00:00:35` (past `lease_expires_at = 00:00:30`).
- If TX B's completion CAS checks `lease_expires_at > pg_catalog.now()`, PostgreSQL evaluates `00:00:30 > 00:00:25` = **`TRUE`** because `now()` is frozen at TX B's start time!
- Thus, a long-running transaction could evaluate a stale timestamp after the real wall-clock lease deadline has passed.

`pg_catalog.clock_timestamp()` returns the **actual current wall-clock time** and advances during a transaction. Therefore, **`pg_catalog.clock_timestamp()` MUST replace `pg_catalog.now()` for all real-time lease expiry and deadline enforcement.**

---

## 2. Consistent Single-Capture Wall-Clock Policy

Calling `pg_catalog.clock_timestamp()` multiple times inside the same SQL statement or PL/pgSQL check can return slightly different timestamps (microsecond skew) between `SET` and `WHERE` clauses or between `lease_expires_at > ...` and `... <= max_processing_deadline`.

**Mandatory Rule:** Capture `pg_catalog.clock_timestamp()` **exactly once** per lease operation (via a `WITH ts AS (SELECT pg_catalog.clock_timestamp() AS now_ts)` CTE or a local PL/pgSQL variable `v_now CONSTANT TIMESTAMPTZ := pg_catalog.clock_timestamp();`), and reuse that single captured `now_ts` / `v_now` across every comparison and assignment in that operation.

---

## 3. Per-Operation Clock Semantics (**SPECIFICATION-ONLY — NOT EXECUTED**)

| # | Operation | Clock Source & Capture Rule | Exact Semantics |
|---|---|---|---|
| **1** | **Lease Acquisition** | `ts.now_ts := pg_catalog.clock_timestamp()` captured once in acquisition statement | Sets `lease_expires_at = ts.now_ts + INTERVAL '30 seconds'`, `max_processing_deadline = ts.now_ts + INTERVAL '5 minutes'`, `lease_generation = lease_generation + 1`, `lease_token = pg_catalog.gen_random_uuid()`, `updated_at = ts.now_ts`. |
| **2** | **Lease Renewal** | `ts.now_ts := pg_catalog.clock_timestamp()` captured once in renewal `UPDATE` | Checks `w.lease_expires_at > ts.now_ts` and `ts.now_ts < w.max_processing_deadline`; sets `lease_expires_at = LEAST(ts.now_ts + INTERVAL '30 seconds', w.max_processing_deadline)` and `updated_at = ts.now_ts`. |
| **3** | **Lease Expiry Check** | `ts.now_ts := pg_catalog.clock_timestamp()` | Lease is active iff `w.lease_expires_at > ts.now_ts`; expired iff `w.lease_expires_at <= ts.now_ts`. |
| **4** | **Max Processing Deadline Check** | `ts.now_ts := pg_catalog.clock_timestamp()` (same `ts.now_ts` as expiry check) | Renewal requires strict `ts.now_ts < w.max_processing_deadline`; completion CAS requires `ts.now_ts <= w.max_processing_deadline`; takeover is permitted when `w.max_processing_deadline <= ts.now_ts`. |
| **5** | **Completion CAS (Inside TX B)** | `ts.now_ts := pg_catalog.clock_timestamp()` captured **at the moment the CAS `UPDATE` executes** (NOT at TX B `BEGIN`) | Evaluates `w.lease_expires_at > ts.now_ts` and `ts.now_ts <= w.max_processing_deadline` against wall-clock time at the end of TX B, defeating stale TX B start times. |
| **6** | **Expired Lease Takeover** | `ts.now_ts := pg_catalog.clock_timestamp()` captured once in takeover `UPDATE` | Permitted when `w.processing_state = 'failed_retryable'` OR (`w.processing_state = 'processing' AND (w.lease_expires_at <= ts.now_ts OR w.max_processing_deadline <= ts.now_ts)`). Resets `max_processing_deadline = ts.now_ts + INTERVAL '5 minutes'` for the new generation. |
| **7** | **Long-Running Transaction Behavior** | TX B `BEGIN` may be old, but CAS `clock_timestamp()` reads current wall-clock | Even if TX B started before expiry, if wall-clock crosses `lease_expires_at` or `max_processing_deadline` before the CAS `UPDATE` runs, the CAS evaluates `FALSE`, updates `0` rows, and rolls back TX B. |
| **8** | **Concurrent Completion vs. Takeover** | Row lock serializes the two `UPDATE`s; each statement captures `clock_timestamp()` when executing | Whoever acquires the row lock first either completes cleanly (if wall-clock still valid) or takes over (if wall-clock expired); the second statement re-evaluates against the committed row and fails with `0` rows updated. |
