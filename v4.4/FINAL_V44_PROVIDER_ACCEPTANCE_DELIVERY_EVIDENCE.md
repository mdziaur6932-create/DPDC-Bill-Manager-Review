# DPDC Bill Manager 2.0 — v4.4 Provider Acceptance vs Delivery Evidence

**Document Version:** `4.4` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Defect Corrected from v4.3 (`T328`)

v4.3 `T328` proposed `accepted_at = COALESCE(accepted_at, delivered_at)`. That is **superseded and prohibited**: a `provider_delivered` webhook must **never** create, backfill, or fabricate `provider_accepted` evidence.

---

## 2. Four Strictly Separate Timestamps & Out-of-Order Handling

| Timestamp / Evidence | Authoritative Source | Out-of-Order Delivery Webhook Behavior |
| :--- | :--- | :--- |
| `request_created_at` | Edge Function pre-call DB insert | Preserved. |
| `provider_accepted_at` | Synchronous outbound provider API 2xx + `provider_message_id` **ONLY** | **Remains `NULL`** if outbound API response was lost (never backfilled from `delivered_at`!). |
| `provider_delivered_at` | HMAC-verified `provider_delivered` webhook | Recorded separately; if `provider_accepted_at IS NULL`, logged as `'delivered_without_api_acceptance_record'`. |
| `user_email_verified_at` | `auth.users.email_confirmed_at IS NOT NULL` **ONLY** | Sole authoritative verification proof; `provider_delivered_at` never grants activation. |
