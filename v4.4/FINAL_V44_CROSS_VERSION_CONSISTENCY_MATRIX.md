# DPDC Bill Manager 2.0 — v4.4 Cross-Version Consistency Matrix (`v2.2`–`v4.4`)

**Document Version:** `4.4` (Documentation-Only Audit — Phase B1 NOT Approved)

---

| Topic | Superseded Rule (`v4.3`) | Canonical `v4.4` Rule |
| :--- | :--- | :--- |
| **Webhook Retries & Deduplication** | `v4.3` `ON CONFLICT DO NOTHING` returned `200 duplicate_ignored` on `failed_retryable` retries. | 3-table design (`webhook_events`, `webhook_processing`, `webhook_attempts`) + 30s leases + CAS stale-worker takeover. |
| **Provider Acceptance vs Delivery** | `v4.3` `T328` used `accepted_at = COALESCE(accepted_at, delivered_at)`. | `provider_accepted_at` set **only** by outbound API 2xx; `provider_delivered` never fabricates acceptance; `email_confirmed_at IS NOT NULL` = verification. |
| **HMAC Timestamp & Replay** | `v4.3` checked only past age (`> 300s`). | Bidirectional check: past age `<= 300s` AND future skew `<= 60s`; raw-body `timingSafeEqual`; `PREVIOUS_SECRET_EXPIRES_AT` hard expiry. |
| **Append-Only Enforcement** | `v4.3` updated `processing_status` in event table. | `webhook_events` & `webhook_attempts` are 100% immutable (`REVOKE UPDATE, DELETE, TRUNCATE` + `trg_immutable_webhook_events` + `ENABLE RLS`). |
| **Index Catalog Verification** | `v4.3` used exact-text `pg_get_expr` string & `indnatts` only. | `indnkeyatts = 1 AND indnatts = 1` + whitespace/paren-normalized `pg_get_expr` + `indrelid` check. |
