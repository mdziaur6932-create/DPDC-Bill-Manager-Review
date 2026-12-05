# DPDC Bill Manager 2.0 — v4.4 Database-Level Append-Only Enforcement

**Document Version:** `4.4` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. True Immutability via Table Separation

- `private.identity_replacement_email_webhook_events` and `private.identity_replacement_webhook_attempts` are **strictly append-only** (zero status updates occur on them).
- Mutable lease/retry state lives separately in `private.identity_replacement_webhook_processing`.

---

## 2. Privileges, Trigger & RLS Specification (**NOT EXECUTED**)

| Control | Specification |
| :--- | :--- |
| **Table Owner** | `postgres` |
| **Privileges** | `REVOKE ALL ON TABLE private.identity_replacement_email_webhook_events FROM PUBLIC, anon, authenticated;` `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE private.identity_replacement_email_webhook_events FROM service_role;` `GRANT INSERT, SELECT ON TABLE private.identity_replacement_email_webhook_events TO service_role;` |
| **Immutability Trigger** | `trg_immutable_webhook_events` (`BEFORE UPDATE OR DELETE ... EXECUTE FUNCTION private.prevent_webhook_event_mutation()`) raises exception for **all** roles (including `service_role` and `postgres` unless disabled in DBA maintenance). |
| **RLS** | `ALTER TABLE private.identity_replacement_email_webhook_events ENABLE ROW LEVEL SECURITY;` with **zero** `anon`/`authenticated` policies; Edge Functions use `service_role` after raw-body HMAC verification. |
| **Privacy & Retention** | Store `raw_body_sha256` (SHA-256 digest) + redacted metadata instead of raw PII payloads; retain per audit-log retention policy. |
