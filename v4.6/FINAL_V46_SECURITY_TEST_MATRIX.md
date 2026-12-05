# DPDC Bill Manager — v4.6 Security Test Matrix (`T367`–`T384`)

**Document Version:** `4.6` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Baseline:** `v4.5/FINAL_V45_SECURITY_TEST_MATRIX.md` (`T01`–`T366`, **0 executed**)  
**Scope:** 18 new specification-only verification tests (`T367`–`T384`) covering lease deadline clamping, 7-predicate completion CAS, TX B rollback, exactly-once boundaries, PostgreSQL expression parser edge cases, and Deno WebCrypto verification.

> **EXECUTION STATUS NOTICE:** Every test in this matrix (`T367`–`T384`, as well as inherited `T01`–`T366`) is **SPECIFICATION-ONLY — NOT EXECUTED**. Zero tests have been executed against live Supabase, PostgreSQL, Deno Edge Runtime, or any email provider.

---

## 1. New v4.6 Security & Reliability Tests (`T367`–`T384`)

| Test ID | Category | Scenario & Expected Result | Status |
|---|---|---|---|
| **T367** | Lease Deadline Renewal | **Bounded renewal near deadline:** Worker holds active lease with `max_processing_deadline = now() + 10s`. Renewal executes `lease_expires_at = pg_catalog.least(pg_catalog.now() + INTERVAL '30 seconds', max_processing_deadline)`. Assert `lease_expires_at == max_processing_deadline` (never `now() + 30s`). | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T368** | Lease Deadline Renewal | **Renewal rejected at/after deadline:** Worker attempts renewal when `pg_catalog.now() >= max_processing_deadline`. Assert `0` rows updated (`pg_catalog.now() < max_processing_deadline` fails). | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T369** | Completion CAS | **7-predicate CAS succeeds before deadline:** Worker holds matching `(provider, provider_event_id, lease_token, lease_generation)` with `status = 'processing'`, `lease_expires_at > now()`, and `now() <= max_processing_deadline`. Assert completion succeeds (`1` row updated). | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T370** | Completion CAS | **7-predicate CAS rejects post-deadline completion:** Worker holds valid `lease_token` and `lease_generation` where `lease_expires_at` has not yet been overwritten, but `pg_catalog.now() > max_processing_deadline`. Assert completion CAS updates `0` rows and TX B rolls back. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T371** | Completion CAS | **7-predicate CAS rejects stale generation/token:** Expired Worker A attempts completion after Worker B took over (`lease_generation` incremented, new `lease_token`, new `max_processing_deadline`). Assert `0` rows updated and TX B rolls back. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T372** | Lease Takeover | **Takeover on expired `max_processing_deadline`:** Worker A's `max_processing_deadline <= now()` even if `lease_expires_at` was near deadline. Worker B takeover succeeds, increments `lease_generation`, issues fresh `lease_token`, and sets `max_processing_deadline = pg_catalog.now() + INTERVAL '5 minutes'`. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T373** | TX B Atomicity | **Full DB rollback on CAS failure:** Worker A applies domain state update (`email_dispatch_evidence` / saga update) inside TX B, then completion CAS affects `0` rows and raises exception. Assert entire TX B rolls back with zero persisted domain writes. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T374** | Crash Recovery | **Crash after TX B commit before HTTP ACK:** Worker A commits TX B (`status = 'processed'`) and crashes before returning HTTP 200. Provider redelivers event; TX A reads `status = 'processed'` and returns idempotent `200 OK` without re-running TX B. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T375** | Exactly-Once Boundary | **Crash after external API call before TX B commit (idempotent provider):** External API supports idempotency key; Worker B retries with identical deterministic key and converges without duplicate external effect. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T376** | Exactly-Once Boundary | **No blind retry without idempotency/reconciliation:** Worker A crashes after external side effect where provider lacks idempotency key and reconciliation API. Assert workflow halts/escalates to manual reconciliation rather than blindly retrying. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T377** | PG Expression Parser | **Single-quoted literal with paren:** Index predicate contains `note <> 'a)'`. Assert naive char-counting paren stripper is rejected and SQL-aware tokenizer does not miscount `)` inside `'a)'`. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T378** | PG Expression Parser | **Escaped single quote with paren:** Index predicate contains `note <> 'it''s ('`. Assert SQL-aware tokenizer handles `''` escape and keeps quote state intact. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T379** | PG Expression Parser | **Double-quoted identifier with paren:** Index predicate contains `"col)" IS NOT NULL`. Assert SQL-aware tokenizer ignores `)` inside double-quoted identifiers. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T380** | PG Expression Parser | **Outer parentheses on real `pg_get_expr` output:** Target-PostgreSQL `pg_get_expr(indpred, indrelid)` returns `((state <> ALL (ARRAY['completed'::text, 'cancelled'::text])))` (or single outer pair). Assert SQL-aware normalization + structural `pg_catalog` check (`indnkeyatts = 1`, `indnatts = 1`, `attname = 'old_auth_user_id'`, `attnotnull = TRUE`) passes only after live PG verification. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T381** | Deno WebCrypto | **Raw `Uint8Array` body preservation:** Verify signature check operates on exact `new Uint8Array(await req.arrayBuffer())` bytes without `req.json()` + `JSON.stringify()` re-serialization. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T382** | Deno WebCrypto | **Strict signature decoding:** Verify non-hex/odd-length hex or malformed base64 signature fails closed with HTTP `401` before `timingSafeEqual`. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T383** | Deno WebCrypto | **Bidirectional timestamp window (`-300s` / `+60s`):** Verify timestamps older than `now - 300s` OR further in the future than `now + 60s` are rejected with HTTP `401`. | **SPECIFICATION-ONLY — NOT EXECUTED** |
| **T384** | Deno WebCrypto | **Bounded secret rotation (`PREVIOUS_SECRET_EXPIRES_AT`):** Verify previous webhook secret is accepted only when `now <= PREVIOUS_SECRET_EXPIRES_AT` and rejected after expiry (`LIVE VERIFICATION REQUIRED`). | **SPECIFICATION-ONLY — NOT EXECUTED** |

---

## 2. Cumulative Test Accounting

- `v2.2`–`v4.4`: `T01`–`T350` (**0 executed**)
- `v4.5`: `T351`–`T366` (**0 executed**)
- `v4.6`: `T367`–`T384` (**0 executed**)
- **Total Specification-Only Tests:** `384` (`T01`–`T384`) — **0 executed**.
