# DPDC Bill Manager — v4.7 8-Condition Completion CAS

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Baseline:** `v4.6` (`04513236281b6c0bbaf483732df56b5a6980ef69`)

---

## 1. Terminology Correction: 7-Predicate -> 8-Condition Completion CAS

`v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md` listed 8 `WHERE` conditions in its Completion CAS SQL while labelling it "7-predicate Completion CAS".

`v4.7` corrects the canonical name to **8-Condition Completion CAS**. All 8 conditions are mandatory:

1. `provider_name = p_provider`
2. `provider_event_id = p_event_id`
3. `processing_state = 'processing'`
4. `lease_token = p_lease_token`
5. `lease_generation = p_lease_generation`
6. `lease_owner_worker_id = p_worker_id`
7. `lease_expires_at > ts.now_ts` *(evaluated with captured `pg_catalog.clock_timestamp()`)*
8. `ts.now_ts <= max_processing_deadline` *(evaluated with the same captured `pg_catalog.clock_timestamp()`)*

---

## 2. Canonical 8-Condition Completion CAS SQL (**SPECIFICATION-ONLY — NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Final statement inside TX B)
WITH ts AS (
  SELECT pg_catalog.clock_timestamp() AS now_ts
)
UPDATE private.identity_replacement_webhook_processing AS w
SET processing_state        = 'succeeded',
    lease_token             = NULL,
    lease_owner_worker_id   = NULL,
    lease_expires_at        = NULL,
    max_processing_deadline = NULL,
    updated_at              = ts.now_ts
FROM ts
WHERE w.provider_name         = p_provider              -- Condition 1
  AND w.provider_event_id     = p_event_id              -- Condition 2
  AND w.processing_state      = 'processing'            -- Condition 3
  AND w.lease_token           = p_lease_token           -- Condition 4
  AND w.lease_generation      = p_lease_generation      -- Condition 5
  AND w.lease_owner_worker_id = p_worker_id             -- Condition 6
  AND w.lease_expires_at      > ts.now_ts               -- Condition 7 (wall-clock)
  AND ts.now_ts               <= w.max_processing_deadline; -- Condition 8 (wall-clock)
```

---

## 3. Mandatory Rollback Rule

- If `ROW_COUNT <> 1` (i.e., `0` rows updated), TX B **MUST** `RAISE EXCEPTION` (e.g., `SQLSTATE 'P0001'`) and **roll back the entire transaction**, ensuring zero persisted domain writes from a stale or expired worker.
- Note that `processing_state = 'succeeded'` (or `'failed_retryable'` / `'failed_terminal'` where applicable) in `v4.6`/`v4.7` must remain consistent with the table's `CHECK` constraint; `v4.6/FINAL_V46_SECURITY_TEST_MATRIX.md` `T369` informally referred to `'processed'`, which is reconciled to `'succeeded'` in `v4.7`.
