# DPDC Bill Manager 2.0 — v4.3 Security Test Matrix (`T313`–`T330`)

**Document Version:** `4.3` (**SPECIFICATION-ONLY — NOT EXECUTED**; 0 Tests Executed; Phase B1 NOT Approved)

---

## v4.3 Security Test Cases (`T313`–`T330`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T313** | Index Postcondition | Index created on wrong relation (`indrelid <> target`) | Step 7 **ABORTS (`RAISE EXCEPTION`)** and rolls back TX. |
| **T314** | Index Postcondition | Index created on wrong column (`new_auth_user_id` instead of `old_auth_user_id`) | Step 7 `pg_attribute` check **ABORTS** TX. |
| **T315** | Index Postcondition | Index created with wrong partial predicate | Step 7 `pg_get_expr` check **ABORTS** TX. |
| **T316** | Index Postcondition | Index has `indisvalid = FALSE` or `indisready = FALSE` post-create | Step 7 **ABORTS** TX. |
| **T317** | Index Concurrency | Concurrent `INSERT` on `identity_replacement_sagas` during index migration TX | Blocked by `ACCESS EXCLUSIVE` lock until commit/rollback. |
| **T318** | Migration Lock Timeout | Long-running query holds lock beyond `lock_timeout = '5s'` | Migration fails fast with `lock_not_available` (`55P03`), zero partial DDL, safe retry. |
| **T319** | `NULL` Preflight Failure | Preflight detects `NULL` in `state` or `last_completed_step` | Preflight reports exact `NULL` counts before `SET NOT NULL` fails. |
| **T320** | Invalid Historical Row | Preflight finds unknown `state` or invalid `(state, last_completed_step, resume_state)` | Migration **ABORTS (`RAISE EXCEPTION`)** for manual reconciliation; never invents history. |
| **T321** | Webhook Deduplication | Duplicate `provider_event_id` delivered by same provider | `UNIQUE (provider_name, provider_event_id)` records `duplicate_ignored` (`200`). |
| **T322** | Webhook Replay Window | Validly signed webhook arrives with timestamp `> 300s` old | **REJECTED** (`rejected_replay_window`). |
| **T323** | Forged Webhook Signature | Payload with invalid HMAC or tampered body | **REJECTED (`401`)** before parsing/trusting metadata. |
| **T324** | Stale-Generation Webhook | Signed webhook for `generation = 1` arrives when Saga is at `generation = 2` | Recorded as `rejected_stale_generation`; current generation unaffected. |
| **T325** | Wrong-Recipient Webhook | Signed webhook recipient differs from `auth.users(new_auth_user_id).email` | Recorded as `rejected_wrong_recipient`; never advances Saga. |
| **T326** | `provider_message_id` Collision | Second dispatch attempts to reuse existing non-null `provider_message_id` | **REJECTED** by `UNIQUE (provider_message_id)`. |
| **T327** | Webhook DB Failure & Retry | Webhook received, DB TX fails transiently | Returns `500` so provider retries idempotently. |
| **T328** | Out-of-Order Webhook (`v4.4` Corrected) | `provider_delivered` arrives before/without `provider_accepted` record | Records `provider_delivered_at` only (`delivered_without_api_acceptance_record`); **`provider_accepted_at` remains `NULL`** (`v4.4/FINAL_V44_PROVIDER_ACCEPTANCE_DELIVERY_EVIDENCE.md`). |
| **T329** | Email Terminology Check | Inspect `v4.1`–`v4.3` email delivery specs | All docs agree `provider_delivered` = SMTP handoff only; `email_confirmed_at IS NOT NULL` = verification. |
| **T330** | Direct Private RPC Denial | `authenticated` / `anon` attempts `private.find_auth_user_by_saga_correlation()` or `private.execute_identity_rebind_saga()` | **DENIED** (`USAGE ON SCHEMA private` & `EXECUTE` revoked). |
