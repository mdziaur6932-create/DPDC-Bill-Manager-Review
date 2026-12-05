# DPDC Bill Manager 2.0 — v4.5 Security Test Matrix (`T349`–`T366`)

**Document Version:** `4.5` (**SPECIFICATION-ONLY — NOT EXECUTED**; 0 Tests Executed; Phase B1 NOT Approved)

---

## v4.5 Security Test Cases (`T349`–`T366`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T349** | Stale Lease Takeover | Worker 1 lease expires; Worker 2 acquires `gen + 1` & new `lease_token`; Worker 1 attempts TX B | Worker 1 TX B CAS matches 0 rows (`stale_or_expired_lease`) and rolls back; Worker 2 result preserved. |
| **T350** | Old Lease Token Completion | Worker sends old `lease_token` after takeover | **REJECTED** by `lease_token = p_lease_token` CAS. |
| **T351** | Worker ID Reuse | Restarted worker reuses same `worker_id` after losing lease | Old attempt has old `lease_token` & `lease_generation` -> **REJECTED**. |
| **T352** | Concurrent Lease Acquisition | Two workers attempt `FOR UPDATE` lease acquisition simultaneously | Only 1 acquires `gen + 1`; second sees active lease and returns `409`/`503`. |
| **T353** | Lease Renewal Race | Worker 1 attempts renewal after `lease_expires_at <= now()` or past `max_processing_deadline` | Renewal updates 0 rows and fails; cannot extend expired or capped lease. |
| **T354** | Crash Before Business Effect | Worker crashes after TX A lease acquisition, before TX B | Lease expires in 30s; retry acquires `gen + 1` and completes TX B. |
| **T355** | Crash After DB Effect Before Ack | Worker crashes after TX B commits `'succeeded'` before HTTP 200 | Retry sees `'succeeded'` and returns `200 duplicate_ignored`. |
| **T356** | External Success + Lost Ack | Outbound email API succeeds remotely, Edge Function drops before saving `provider_accepted_at` | Outbox stays `request_created` -> `recovery_required` / provider reconciliation before retry. |
| **T357** | Duplicate Outbox Dispatch | Duplicate outbox dispatch attempted with same `dispatch_idempotency_key` | Prevented by `UNIQUE (dispatch_idempotency_key)` + provider idempotency key. |
| **T358** | Idempotency Key Collision | Different saga/generation attempts to reuse `dispatch_idempotency_key` | **REJECTED (`23505`)**. |
| **T359** | Deno Web Crypto HMAC | Edge Function verifies raw `Uint8Array` body using `crypto.subtle.verify("HMAC", ...)` (zero Node globals) | Valid signature returns `200`; tampered body returns `401`. |
| **T360** | Malformed Signature / Encoding | Non-hex / truncated / invalid-UTF8 signature header sent | Returns `401 Unauthorized` immediately without throwing 500. |
| **T361** | Timestamp Boundaries | Webhook at `-301s` (past) and `+61s` (future) vs `-300s` and `+60s` | `-301s` and `+61s` **REJECTED**; `-300s` and `+60s` accepted. |
| **T362** | Balanced Outer Parens | Deparsed `((state <> ALL (...)))` stripped cleanly to `state <> ALL (...)` | Passes balanced stripper. |
| **T363** | Meaningful Parens Preserved | Expression `(a = 1) OR (b = 2)` checked by balanced stripper | **NOT** stripped (depth hits 0 mid-string) — prevents `btrim` corruption! |
| **T364** | Catalog False-Positive (`INCLUDE`) | Index on `(old_auth_user_id) INCLUDE (state)` (`indnkeyatts = 1, indnatts = 2`) | Rejected by `indnatts <> 1` and safely repaired. |
| **T365** | Catalog False-Negative (PG 15–17) | PG 16 wraps `indpred` in outer parens | Balanced stripper normalizes cleanly without spurious drop. |
| **T366** | Secret Rotation Window | Webhook signed with `PREVIOUS_WEBHOOK_SECRET` before vs after `PREVIOUS_SECRET_EXPIRES_AT` | Accepted before expiry; **REJECTED (`401`)** after expiry. |
