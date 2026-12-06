# DPDC Bill Manager — v4.7 Concurrency, Row Locking & Transaction Isolation Audit

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Baseline:** `v4.6` (`04513236281b6c0bbaf483732df56b5a6980ef69`)

---

## 1. Audited Lifecycle Scenario

1. **Worker A** acquires lease (`lease_generation = 1`, `lease_token = T1`, `lease_expires_at = T0 + 30s`, `max_processing_deadline = T0 + 5m`).
2. **Worker A** begins **TX B** at `T0 + 25s` and performs domain/audit DB writes.
3. **Wall-clock lease expires** (`T0 + 30s`) while TX B is still running.
4. **Worker B** attempts lease takeover (`UPDATE ... WHERE ... (lease_expires_at <= ts.now_ts OR max_processing_deadline <= ts.now_ts)`).
5. **Worker A** attempts its 8-Condition Completion CAS at the end of TX B.
6. **Worker B** runs its own TX B and attempts its 8-Condition Completion CAS.

---

## 2. PostgreSQL Row-Level Locking & Isolation Behavior

In PostgreSQL, any `UPDATE` (or `SELECT ... FOR UPDATE`) on `private.identity_replacement_webhook_processing` acquires a **row-level exclusive lock** on the target row until the updating transaction commits or rolls back. Two concurrent `UPDATE`s on the same `(provider_name, provider_event_id)` row **cannot commit simultaneously**; PostgreSQL serializes their row modification.

### Outcome A: Worker B Acquires Row Lock First (Takeover Commits Before Worker A's CAS)
- **Under `READ COMMITTED` (PostgreSQL default):**
  1. Worker B's takeover `UPDATE` sees `lease_expires_at <= ts.now_ts`, increments `lease_generation = 2`, sets `lease_token = T2`, `lease_owner_worker_id = B`, and commits.
  2. Worker A's 8-Condition Completion CAS `UPDATE` either blocks on Worker B's row lock until Worker B commits, or runs after Worker B commits. In either case, PostgreSQL `READ COMMITTED` **re-fetches the latest committed row version** and re-evaluates the `WHERE` clause.
  3. Because `lease_token` is now `T2` (`!= T1`), `lease_generation` is `2` (`!= 1`), and `lease_owner_worker_id` is `B` (`!= A`), Worker A's CAS updates **`0` rows**.
  4. Worker A's TX B raises an exception and **rolls back 100% of Worker A's domain writes**.
  5. Worker B completes its own TX B cleanly with `lease_generation = 2`, `lease_token = T2`.
- **Under `REPEATABLE READ` / `SERIALIZABLE`:**
  1. Worker B commits takeover (`generation = 2`).
  2. When Worker A's TX B attempts to `UPDATE` the row that was modified after Worker A's snapshot began, PostgreSQL aborts Worker A with `ERROR: could not serialize access due to concurrent update` (`SQLSTATE 40001`), rolling back 100% of Worker A's TX B.

### Outcome B: Worker A's CAS Reaches the Row Lock Before Worker B's Takeover Commits
- **Because Worker A's CAS uses `pg_catalog.clock_timestamp()` (NOT `now()`):**
  1. Even though Worker A's TX B began at `T0 + 25s` (before expiry), the CAS `UPDATE` captures `ts.now_ts := pg_catalog.clock_timestamp()` at execution time (`> T0 + 30s`).
  2. Condition 7 (`w.lease_expires_at > ts.now_ts`) evaluates to **`FALSE`** (and if past 5m, Condition 8 `ts.now_ts <= w.max_processing_deadline` also evaluates to **`FALSE`**).
  3. Worker A's CAS updates **`0` rows**, raises an exception, and **rolls back 100% of Worker A's domain writes** without ever overwriting the row.
  4. Worker B's takeover proceeds normally and acquires `generation = 2`.

### Outcome C: Worker A's CAS Completes *Before* Wall-Clock Expiry (`ts.now_ts < T0 + 30s`)
- Worker A's CAS holds the row lock, evaluates all 8 conditions as `TRUE`, sets `processing_state = 'succeeded'`, clears lease fields, and commits TX B.
- If Worker B's takeover was waiting on the row lock, `READ COMMITTED` re-evaluates Worker B's `WHERE` clause against the committed `'succeeded'` row -> `processing_state = 'processing'` is `FALSE` -> Worker B's takeover updates **`0` rows** and exits cleanly as a no-op/already-succeeded event.

---

## 3. Exact Guarantee Boundary (No Overclaiming)

- **Guaranteed by PostgreSQL:** Within a single PostgreSQL database, row-level locking + single-capture `clock_timestamp()` + 8-Condition Completion CAS + rollback on `ROW_COUNT <> 1` guarantees that **at most one worker can commit TX B domain effects + `'succeeded'` state**.
- **NOT Guaranteed by PostgreSQL Alone:** If Worker A made a non-idempotent external HTTP/API call *before* TX B and then lost its lease, PostgreSQL cannot roll back that remote external side effect; external side effects remain governed by `v4.6/FINAL_V46_TRANSACTION_ATOMICITY_AND_CRASH_RECOVERY.md` (idempotency keys / reconciliation / manual recovery).
