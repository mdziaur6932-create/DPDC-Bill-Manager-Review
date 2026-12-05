# DPDC Bill Manager 2.0 — v4.5 Webhook Lease Fencing & Stale Worker Safety

**Document Version:** `4.5` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **SUPERSEDED IN PART BY `v4.6`:** The lease renewal bound (`pg_catalog.least(pg_catalog.now() + INTERVAL '30 seconds', max_processing_deadline)`) and 7-predicate completion CAS (`AND pg_catalog.now() <= max_processing_deadline`) in `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md` supersede the `v4.5` renewal and 6-predicate completion CAS rules below.

---

## 1. Fencing Columns on `private.identity_replacement_webhook_processing`

- `lease_token UUID` (fresh `pg_catalog.gen_random_uuid()` on **every** acquisition)
- `lease_generation BIGINT NOT NULL DEFAULT 0` (monotonically incremented `+ 1` on **every** acquisition)
- `lease_owner_worker_id UUID`
- `lease_expires_at TIMESTAMPTZ`
- `max_processing_deadline TIMESTAMPTZ` (set on first acquisition to `now() + INTERVAL '5 minutes'`, capping total lease renewals)

---

## 2. State-Transition & Fencing Table

| Current State | Precondition | Action & Fencing Update | Stale Worker Outcome |
| :--- | :--- | :--- | :--- |
| *(none)* / `'failed_retryable'` | `FOR UPDATE` acquired | `lease_generation = lease_generation + 1`, `lease_token = gen_random_uuid()`, `lease_expires_at = now() + 30s`, `processing_state = 'processing'`. | Prior `lease_token` & `lease_generation` invalidated. |
| `'processing'` (expired) | `lease_expires_at <= pg_catalog.now()` | Same atomic takeover (`lease_generation + 1`, new `lease_token`). | Expired worker cannot renew or complete. |
| `'processing'` (renewal) | `lease_token`, `lease_generation`, `worker_id` match AND `lease_expires_at > now()` AND `now() < max_processing_deadline` | `lease_expires_at = now() + 30s` (same `lease_token` & `lease_generation`). | Rejected if expired or past `max_processing_deadline`. |
| `'processing'` (completion TX B) | `lease_token`, `lease_generation`, `worker_id` match AND `lease_expires_at > now()` | Sets `'succeeded'`, clears `lease_token = NULL`, `lease_expires_at = NULL`. | **0 rows updated -> TX B rolls back** (stale worker cannot overwrite newer result!). |

---

## 3. SQL-Level Completion CAS (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Inside TX B with DB-only business effects)
UPDATE private.identity_replacement_webhook_processing
SET processing_state = 'succeeded',
    lease_token = NULL,
    lease_owner_worker_id = NULL,
    lease_expires_at = NULL,
    updated_at = pg_catalog.now()
WHERE provider_name = p_provider
  AND provider_event_id = p_event_id
  AND processing_state = 'processing'
  AND lease_token = p_lease_token
  AND lease_generation = p_lease_generation
  AND lease_owner_worker_id = p_worker_id
  AND lease_expires_at > pg_catalog.now();

IF NOT FOUND THEN
  RAISE EXCEPTION 'stale_or_expired_lease: rolling back TX B';
END IF;
```
- **Worker ID Reuse Safety:** Even if a restarted worker reuses `p_worker_id`, `lease_token` and `lease_generation` are unique per acquisition, preventing stale completion.
