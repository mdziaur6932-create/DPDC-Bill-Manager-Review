# DPDC Bill Manager 2.0 — v4.6 Lease Deadline & Fencing Corrections

**Document Version:** `4.6` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **SUPERSEDED BY `v4.7`:** In this document, invalid schema-qualified `pg_catalog.least(...)` is superseded by `LEAST(...)` (`v4.7/FINAL_V47_POSTGRESQL_LEAST_SYNTAX_CORRECTION.md`), `pg_catalog.now()` in lease-critical SQL is superseded by single-captured `pg_catalog.clock_timestamp()` (`v4.7/FINAL_V47_CLOCK_TIMESTAMP_AND_LEASE_SEMANTICS.md`), and "7-predicate Completion CAS" is corrected to **8-Condition Completion CAS** (`v4.7/FINAL_V47_EIGHT_CONDITION_COMPLETION_CAS.md`).

---

## 1. Defects Corrected from v4.5

1. `v4.5` renewal extended `lease_expires_at` by a full `+ 30 seconds` whenever `now() < max_processing_deadline`, allowing `lease_expires_at` to exceed `max_processing_deadline`.
2. `v4.5` completion CAS checked `lease_expires_at > now()` without checking `pg_catalog.now() <= max_processing_deadline`.

---

## 2. Per-Generation `max_processing_deadline` & Bounded Renewal (**NOT EXECUTED**)

- **Scope of `max_processing_deadline`:** **Per lease generation** — each successful acquisition or takeover atomically increments `lease_generation = lease_generation + 1`, assigns a fresh `lease_token = pg_catalog.gen_random_uuid()`, sets `lease_expires_at = pg_catalog.now() + INTERVAL '30 seconds'`, and sets `max_processing_deadline = pg_catalog.now() + INTERVAL '5 minutes'`.
- **Bounded Renewal SQL:**
```sql
-- SPECIFICATION-ONLY — NOT EXECUTED
UPDATE private.identity_replacement_webhook_processing
SET lease_expires_at = pg_catalog.least(pg_catalog.now() + INTERVAL '30 seconds', max_processing_deadline),
    updated_at = pg_catalog.now()
WHERE provider_name = p_provider
  AND provider_event_id = p_event_id
  AND processing_state = 'processing'
  AND lease_token = p_lease_token
  AND lease_generation = p_lease_generation
  AND lease_owner_worker_id = p_worker_id
  AND lease_expires_at > pg_catalog.now()
  AND pg_catalog.now() < max_processing_deadline;
```
- **7-Predicate Completion CAS SQL:**
```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Inside TX B)
UPDATE private.identity_replacement_webhook_processing
SET processing_state = 'succeeded',
    lease_token = NULL,
    lease_owner_worker_id = NULL,
    lease_expires_at = NULL,
    max_processing_deadline = NULL,
    updated_at = pg_catalog.now()
WHERE provider_name = p_provider
  AND provider_event_id = p_event_id
  AND processing_state = 'processing'
  AND lease_token = p_lease_token
  AND lease_generation = p_lease_generation
  AND lease_owner_worker_id = p_worker_id
  AND lease_expires_at > pg_catalog.now()
  AND pg_catalog.now() <= max_processing_deadline;
```
- **Takeover After Deadline/Lease Expiry:** Permitted when `processing_state = 'failed_retryable'` OR (`processing_state = 'processing' AND (lease_expires_at <= pg_catalog.now() OR max_processing_deadline <= pg_catalog.now())`), atomically invalidating the prior `lease_token`, bumping `lease_generation + 1`, and issuing a new 5-minute `max_processing_deadline`.
- **Failure & Crash Matrix:** Renewal failure aborts worker cleanly; completion CAS `0` rows rolls back TX B; crash before TX B lets lease/deadline expire -> next retry takes over cleanly.
