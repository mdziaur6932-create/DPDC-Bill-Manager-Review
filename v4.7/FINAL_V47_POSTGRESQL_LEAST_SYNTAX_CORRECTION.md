# DPDC Bill Manager — v4.7 PostgreSQL `LEAST(...)` Syntax Correction

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Baseline:** `v4.6` (`04513236281b6c0bbaf483732df56b5a6980ef69`)

---

## 1. Defect Identified in v4.6

In `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md` (and referenced across `v4.6/` and `v4.5/` supersession notices), bounded lease renewal was written as:

```sql
-- INVALID POSTGRESQL SYNTAX (v4.6)
SET lease_expires_at = pg_catalog.least(pg_catalog.now() + INTERVAL '30 seconds', max_processing_deadline)
```

In PostgreSQL's SQL grammar (`gram.y`), `LEAST(...)` and `GREATEST(...)` are **special SQL value expressions** (`MinMaxExpr`), **not** ordinary functions registered in `pg_catalog.pg_proc`. Qualifying `LEAST` with `pg_catalog.` is invalid SQL syntax in PostgreSQL and fails parsing/execution.

---

## 2. Canonical v4.7 Rule

1. **Special SQL Expressions (Never Schema-Qualify):** Use unqualified `LEAST(expression_1, expression_2)` (and `GREATEST(...)` if ever used).
2. **Ordinary `pg_catalog` Functions (Retain Schema Qualification):** Retain `pg_catalog.` schema qualification for ordinary built-in functions used inside `SECURITY DEFINER` / hardened `search_path` contexts, including:
   - `pg_catalog.clock_timestamp()`
   - `pg_catalog.gen_random_uuid()`
   - `pg_catalog.now()` *(only for non-lease audit/default columns where transaction-start time is intentionally desired, never for lease-critical expiry/deadline checks)*

---

## 3. Corrected Bounded Renewal Expression (**SPECIFICATION-ONLY — NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED
WITH ts AS (
  SELECT pg_catalog.clock_timestamp() AS now_ts
)
UPDATE private.identity_replacement_webhook_processing AS w
SET lease_expires_at = LEAST(ts.now_ts + INTERVAL '30 seconds', w.max_processing_deadline),
    updated_at       = ts.now_ts
FROM ts
WHERE w.provider_name         = p_provider
  AND w.provider_event_id     = p_event_id
  AND w.processing_state      = 'processing'
  AND w.lease_token           = p_lease_token
  AND w.lease_generation      = p_lease_generation
  AND w.lease_owner_worker_id = p_worker_id
  AND w.lease_expires_at      > ts.now_ts
  AND ts.now_ts               < w.max_processing_deadline;
```

---

## 4. Occurrences Audited Across `v2.2`–`v4.6`

A repository-wide `git grep` of `pg_catalog.least` across `v2.2`–`v4.6` identified occurrences in:
- `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md`
- `v4.6/FINAL_V46_EXECUTIVE_AUDIT.md`
- `v4.6/FINAL_V46_CROSS_VERSION_CONSISTENCY_MATRIX.md`
- `v4.6/FINAL_V46_SECURITY_TEST_MATRIX.md` (`T367`)
- `v4.6/FINAL_V46_REMAINING_RISKS_AND_LIVE_GATES.md` (`LG-02`)
- `v4.6/FINAL_V46_PHASE_B1_APPROVAL_CHECKLIST.md`
- `v4.5/FINAL_V45_WEBHOOK_LEASE_FENCING_SPEC.md` (in its `v4.6` supersession banner)

All `v4.6` lease-renewal and `LEAST` specifications are superseded by this document and `v4.7/FINAL_V47_CLOCK_TIMESTAMP_AND_LEASE_SEMANTICS.md`.
