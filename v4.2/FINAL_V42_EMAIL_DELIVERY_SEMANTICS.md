# DPDC Bill Manager 2.0 — v4.2 Email Provider Delivery Semantics

**Document Version:** `4.2` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## Authoritative 4-Stage Email Lifecycle

| Stage | Exact Meaning | Authoritative Evidence | What It Does **NOT** Prove |
| :--- | :--- | :--- | :--- |
| **1. `request_created`** | Edge Function recorded dispatch intent before calling mailer/SMTP. | `private.identity_replacement_email_dispatches` (`status = 'request_created'`). | Provider acceptance, delivery, or verification. |
| **2. `provider_accepted`** | Mailer/SMTP API returned synchronous 2xx + non-null `provider_message_id`. | `status = 'provider_accepted'`, `provider_message_id IS NOT NULL`, `accepted_at IS NOT NULL`. | Mail-server delivery, Inbox placement, or verification. |
| **3. `provider_delivered`** | Provider webhook (HMAC-verified) reported SMTP handoff to recipient mail server. | `status = 'provider_delivered'`, `delivered_at IS NOT NULL`. | **Does NOT prove Inbox placement, absence of spam filtering, or that the user read the email.** |
| **4. `user_email_verified`** | Tenant clicked verification link / completed OTP. | **`auth.users.email_confirmed_at IS NOT NULL` (Sole authoritative address-verification proof).** | N/A — authoritative. |
