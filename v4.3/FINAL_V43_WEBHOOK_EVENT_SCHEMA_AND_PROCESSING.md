# DPDC Bill Manager 2.0 — v4.3 Webhook Event Schema & Processing Spec

**Document Version:** `4.3` *(Superseded on retry lease handling, bidirectional `-300s`/`+60s` timestamp skew, and 3-table append-only separation by authoritative `v4.4/FINAL_V44_WEBHOOK_RETRY_STATE_MACHINE.md`, `v4.4/FINAL_V44_HMAC_TIMESTAMP_REPLAY_SECURITY.md`, and `v4.4/FINAL_V44_APPEND_ONLY_DATABASE_ENFORCEMENT.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Architecture Choice: Separate Append-Only Event Table

Webhook events are stored in a **separate append-only table** `private.identity_replacement_email_webhook_events` (not overwritten inside `private.identity_replacement_email_dispatches`) so that multiple provider lifecycle events per dispatch (`accepted`, `delivered`, `deferred`, `bounced`) and duplicate/rejected replays are preserved forensically with `UNIQUE (provider_name, provider_event_id)`.

### Schema (`private.identity_replacement_email_webhook_events`, **NOT EXECUTED**)
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `provider_name TEXT NOT NULL`
- `provider_event_id TEXT NOT NULL`
- `provider_message_id TEXT NOT NULL`
- `saga_id UUID`
- `generation BIGINT`
- `new_auth_user_id UUID`
- `normalized_recipient TEXT`
- `dispatch_idempotency_key UUID`
- `provider_event_type TEXT NOT NULL`
- `received_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`
- `processed_at TIMESTAMPTZ`
- `signature_verified BOOLEAN NOT NULL`
- `processing_status TEXT NOT NULL CHECK (processing_status IN ('accepted','duplicate_ignored','rejected_invalid_sig','rejected_replay_window','rejected_stale_generation','rejected_wrong_recipient','rejected_uncorrelated','failed_retryable'))`
- `duplicate_replay_outcome TEXT`
- **Constraints & Indexes:** `UNIQUE (provider_name, provider_event_id)`, `INDEX idx_webhook_msg (provider_message_id, received_at DESC)`, `INDEX idx_webhook_saga (saga_id, generation)`.

---

## 2. Metadata Correlation, Signature Verification & Processing Rules

1. **Outbound Metadata:** Edge Function sends `dpdc_saga_id`, `dpdc_generation`, `dpdc_dispatch_key`, and `dpdc_new_auth_user_id` as provider metadata.
2. **Raw-Body HMAC & Secret Rotation:** Edge Function verifies provider HMAC signature against the **exact raw request body** using `ACTIVE_WEBHOOK_SECRET` (or `PREVIOUS_WEBHOOK_SECRET` during rotation). Unsigned/forged payloads are rejected (`401`) and never trusted for generation or recipient identity.
3. **Replay Window:** Reject timestamps older than `300 seconds` (`rejected_replay_window`).
4. **Transactional Processing & Deduplication:**
   - Insert into `identity_replacement_email_webhook_events` (`ON CONFLICT (provider_name, provider_event_id) DO NOTHING`); if conflict -> return `200 duplicate_ignored`.
   - Look up `private.identity_replacement_email_dispatches` by `provider_message_id` and lock `private.identity_replacement_sagas` (`FOR UPDATE`).
   - Verify DB `saga_id`, `generation`, and `normalized_recipient_email` match; reject stale generations (`rejected_stale_generation`), wrong recipients (`rejected_wrong_recipient`), and message-ID collisions.
   - If DB processing fails after receipt, return `500` so the provider retries idempotently.
