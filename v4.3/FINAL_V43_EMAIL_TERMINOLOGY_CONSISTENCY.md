# DPDC Bill Manager 2.0 — v4.3 Email Terminology Consistency

**Document Version:** `4.3` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Resolving v4.1 Ambiguity

`v4.1/FINAL_V41_EMAIL_DISPATCH_EVIDENCE_SPEC.md` previously marked `provider_delivered` with `Proves Delivery? = Yes`. That phrasing is **superseded**.

## 2. Canonical Definitions (Authoritative Across v4.1–v4.3)

- **`request_created`**: Dispatch intent persisted in `private.identity_replacement_email_dispatches`.
- **`provider_accepted`**: Provider/SMTP API accepted the request (`2xx` + `provider_message_id`).
- **`provider_delivered`**: Provider reports SMTP handoff to the recipient mail server. **Explicitly does NOT prove Inbox placement, absence of spam filtering, or that the user read the email.**
- **`user_email_verified`**: `auth.users.email_confirmed_at IS NOT NULL` — the **sole** authoritative evidence of verified address ownership.
