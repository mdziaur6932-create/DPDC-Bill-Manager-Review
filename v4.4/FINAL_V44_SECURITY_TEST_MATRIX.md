# DPDC Bill Manager 2.0 — v4.4 Security Test Matrix (`T331`–`T348`)

**Document Version:** `4.4` (**SPECIFICATION-ONLY — NOT EXECUTED**; 0 Tests Executed; Phase B1 NOT Approved)

---

## v4.4 Security Test Cases (`T331`–`T348`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T331** | Webhook Retry (Succeeded) | Same `provider_event_id` retried after `processing_state = 'succeeded'` | Returns `200 duplicate_ignored`; zero duplicate business effects; attempt logged. |
| **T332** | Webhook Retry (Retryable Failure) | Same `provider_event_id` retried after `processing_state = 'failed_retryable'` | CAS acquires lease (`'processing'`), increments `attempt_count`, resumes & commits `'succeeded'`. |
| **T333** | Concurrent Duplicate Webhooks | Two workers receive same `provider_event_id` simultaneously | Worker 1 acquires 30s lease; Worker 2 sees active lease and returns `409`/`503` (zero double execution). |
| **T334** | Lease Expiration | Worker 1 acquires lease and stalls `> 30s` (`lease_expires_at <= now()`) | Worker 2 CAS takes over expired lease, completes TX B, and logs attempt. |
| **T335** | Crash After Event Insert | Worker crashes after TX A commits receipt + `'processing'` lease | Lease expires in 30s; retry resumes cleanly. |
| **T336** | Crash After Business Effect | Worker crashes after TX B commits `'succeeded'` before sending HTTP 200 | Retry sees `processing_state = 'succeeded'` and returns `200 duplicate_ignored`. |
| **T337** | Out-of-Order Delivery Webhook | `provider_delivered` arrives while dispatch is `'request_created'` (`provider_accepted_at IS NULL`) | Records `provider_delivered_at` only; **`provider_accepted_at` remains `NULL`** (`T328` corrected). |
| **T338** | Delivery Without API Acceptance | `provider_delivered` arrives with no outbound API acceptance record | Logged as `'delivered_without_api_acceptance_record'`; never fabricates `provider_accepted` or `email_confirmed_at`. |
| **T339** | Lost Outbound API Response | Outbound mailer API times out; later delivery webhook arrives | `provider_accepted_at` stays `NULL`; `auth.users.email_confirmed_at IS NOT NULL` still required for activation. |
| **T340** | Future Timestamp Skew | Signed webhook arrives with timestamp `> 60s` in the future | **REJECTED** (`rejected_replay_window`). |
| **T341** | Past Timestamp Window | Signed webhook arrives with timestamp `> 300s` in the past | **REJECTED** (`rejected_replay_window`). |
| **T342** | Invalid HMAC | Webhook with forged signature or modified whitespace in body | **REJECTED (`401`)** via raw-body `crypto.timingSafeEqual`. |
| **T343** | Secret Rotation Expiry | Webhook signed with `PREVIOUS_WEBHOOK_SECRET` before vs after `PREVIOUS_SECRET_EXPIRES_AT` | Accepted before expiry; **REJECTED** after expiry. |
| **T344** | Direct `UPDATE` on `webhook_events` | `service_role` or `postgres` attempts `UPDATE` on `identity_replacement_email_webhook_events` | **BLOCKED** by `REVOKE UPDATE` and `trg_immutable_webhook_events`. |
| **T345** | Direct `DELETE` on `webhook_events` | `service_role` or `postgres` attempts `DELETE` on `identity_replacement_email_webhook_events` | **BLOCKED** by `REVOKE DELETE` and `trg_immutable_webhook_events`. |
| **T346** | Unauthorized Reads/Writes | `anon` or `authenticated` attempts `SELECT`/`INSERT` on `webhook_events` or `webhook_processing` | **DENIED** (`REVOKE ALL` + `ENABLE RLS`). |
| **T347** | Index False-Positive (`INCLUDE`) | Existing index on `old_auth_user_id` has an extra `INCLUDE` column (`indnkeyatts = 1, indnatts = 2`) | Detected by `indnatts <> 1` check and safely repaired. |
| **T348** | Index False-Negative (PG Paren Formatting) | PG 15 vs 16 `pg_get_expr` adds outer parentheses | Normalized paren/whitespace comparison passes valid index without spurious drop. |
