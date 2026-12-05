# DPDC Bill Manager 2.0 — v4.4 Webhook Retry & Lease State Machine

**Document Version:** `4.4` *(Extended with per-acquisition `lease_token`, monotonic `lease_generation`, and `max_processing_deadline` fencing in authoritative `v4.5/FINAL_V45_WEBHOOK_LEASE_FENCING_SPEC.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Defect Corrected from v4.3

In v4.3, `INSERT INTO identity_replacement_email_webhook_events ... ON CONFLICT DO NOTHING` caused a retried `failed_retryable` webhook to return `200 duplicate_ignored` and never resume processing.

---

## 2. Three-Table Separation & Lease State Machine

- **Table 1 (`private.identity_replacement_email_webhook_events`):** 100% immutable append-only receipt (`UNIQUE (provider_name, provider_event_id)`, `raw_body_sha256`, `signature_verified`, `received_at`).
- **Table 2 (`private.identity_replacement_webhook_processing`):** Mutable lease/state (`PK (provider_name, provider_event_id)`, `processing_state IN ('received','processing','succeeded','failed_retryable','permanently_rejected')`, `lease_owner_worker_id UUID`, `lease_expires_at TIMESTAMPTZ`, `attempt_count INTEGER`, `last_error_code TEXT`).
- **Table 3 (`private.identity_replacement_webhook_attempts`):** Immutable append-only journal of every receipt and processing attempt.

| Current State | Condition | Transition & Lease Action | HTTP Response |
| :--- | :--- | :--- | :---: |
| *(none)* | First-time receipt | TX A: insert receipt + insert `processing` (`'processing'`, `lease_expires_at = now() + 30s`, `attempt_count = 1`) + insert attempt row. | Continues to TX B |
| `'succeeded'` | Already processed | `FOR UPDATE` returns immediately; zero business effects re-run. | `200 duplicate_ignored` |
| `'processing'` | `lease_expires_at > pg_catalog.now()` | Active worker holds valid lease; reject concurrent duplicate. | `409` / `503` (retryable) |
| `'failed_retryable'` OR (`'processing'` & `lease_expires_at <= now()`) | Stale/failed event | CAS acquires lease (`processing_state = 'processing'`, `lease_owner_worker_id = new_worker`, `lease_expires_at = now() + 30s`, `attempt_count + 1`) + logs attempt. | Continues to TX B |
| `'permanently_rejected'` | Invalid sig/replay/stale gen/wrong recipient | No reprocessing; logs replay attempt. | `200` / `4xx` rejected |

---

## 3. SQL-Level Lease Acquisition & Completion Pseudocode (**NOT EXECUTED**)

```sql
-- TX A (Lease Acquisition):
INSERT INTO private.identity_replacement_email_webhook_events (...) VALUES (...) ON CONFLICT DO NOTHING;
INSERT INTO private.identity_replacement_webhook_processing (...) VALUES (..., 'received', NULL, NULL, 0) ON CONFLICT DO NOTHING;

SELECT * INTO v_proc FROM private.identity_replacement_webhook_processing
WHERE provider_name = p_provider AND provider_event_id = p_event_id FOR UPDATE;

IF v_proc.processing_state = 'succeeded' THEN RETURN 'duplicate_ignored'; END IF;
IF v_proc.processing_state = 'permanently_rejected' THEN RETURN 'permanently_rejected'; END IF;
IF v_proc.processing_state = 'processing' AND v_proc.lease_expires_at > pg_catalog.now() THEN RETURN 'lease_active_retry_later'; END IF;

UPDATE private.identity_replacement_webhook_processing
SET processing_state = 'processing', lease_owner_worker_id = p_worker_id,
    lease_expires_at = pg_catalog.now() + INTERVAL '30 seconds', attempt_count = attempt_count + 1
WHERE provider_name = p_provider AND provider_event_id = p_event_id;
-- Commit TX A; run idempotent business effect + CAS (WHERE lease_owner_worker_id = p_worker_id) -> 'succeeded' in TX B.
```
- **Crash Points:** Crash after TX A -> lease expires in 30s, retry re-acquires and resumes. Crash after TX B -> retry sees `'succeeded'` and returns `200 duplicate_ignored`.
