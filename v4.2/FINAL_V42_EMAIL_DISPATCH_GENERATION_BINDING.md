# DPDC Bill Manager 2.0 — v4.2 Email Dispatch Generation Binding

**Document Version:** `4.2` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Schema & Uniqueness (`private.identity_replacement_email_dispatches`)

- `id UUID PRIMARY KEY`
- `saga_id UUID NOT NULL REFERENCES private.identity_replacement_sagas(id) ON DELETE RESTRICT`
- `generation BIGINT NOT NULL`
- `new_auth_user_id UUID NOT NULL REFERENCES auth.users(id)`
- `normalized_recipient_email TEXT NOT NULL`
- `dispatch_idempotency_key UUID NOT NULL UNIQUE`
- `provider_message_id TEXT`
- `status TEXT NOT NULL CHECK (status IN ('request_created','provider_accepted','provider_delivered','delivery_failed','superseded'))`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`
- `accepted_at TIMESTAMPTZ`
- `delivered_at TIMESTAMPTZ`
- **Unique Indexes:** `UNIQUE (dispatch_idempotency_key)`, `UNIQUE (provider_message_id) WHERE provider_message_id IS NOT NULL`, `UNIQUE (saga_id, generation, dispatch_idempotency_key)`.

---

## 2. Webhook Security, Stale-Generation & Collision Rules

| Event / Edge Case | Mandatory Handling |
| :--- | :--- |
| **Webhook Authenticity & Replay** | Verify provider HMAC signature against raw request body + timestamp window (`<= 300s`) + persistent deduplication in `private.identity_replacement_email_webhook_events` (`UNIQUE (provider_name, provider_event_id)` per `v4.3/FINAL_V43_WEBHOOK_EVENT_SCHEMA_AND_PROCESSING.md`). |
| **Duplicate Webhook** | If `provider_message_id` is already `'provider_delivered'`, return 200 idempotent no-op. |
| **Out-of-Order Webhook** | If `provider_delivered` arrives while row is `'request_created'`, verify `saga_id` + `generation` + `normalized_recipient_email` match and set `accepted_at = COALESCE(accepted_at, delivered_at)`. |
| **Stale-Generation Rejection** | Lock `saga` (`FOR UPDATE`); if `dispatch.generation <> saga.generation`, mark `'superseded'` and **never advance the current generation**. |
| **Wrong-Recipient Rejection** | If normalized email <> `auth.users(new_auth_user_id).email`, reject and log `security.email_dispatch_recipient_mismatch`. |
| **Provider Message ID Collision** | Enforced by `UNIQUE (provider_message_id) WHERE provider_message_id IS NOT NULL` -> rejects cross-saga collision (`23505`). |
| **Retry & Timeout Recovery** | Timeout leaves `'request_created'`; Saga enters `recovery_required` (`resume_state = 'email_dispatch_pending'`); retry uses a new `dispatch_idempotency_key` on `new_auth_user_id` (no second `createUser`). |
