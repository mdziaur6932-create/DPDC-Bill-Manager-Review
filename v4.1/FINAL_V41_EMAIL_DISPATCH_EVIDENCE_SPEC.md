# DPDC Bill Manager 2.0 — v4.1 Email Dispatch Evidence Specification

**Document Version:** `4.1` *(Extended by authoritative `v4.2/FINAL_V42_EMAIL_DELIVERY_SEMANTICS.md` and `v4.2/FINAL_V42_EMAIL_DISPATCH_GENERATION_BINDING.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Defect Corrected from v4.0

v4.0 (`FINAL_V40_SAGA_MIGRATION_EVIDENCE_SPEC.md` & `T257`) treated `database_rebind_completed` DB evidence as sufficient proof to set `last_completed_step = 'email_dispatched'`. **Database Rebind completion NEVER proves email dispatch.**

---

## 2. Four Distinct Email Lifecycle Stages & Authoritative Evidence

| Stage | Meaning | Authoritative Evidence Required | Proves Delivery? |
| :--- | :--- | :--- | :---: |
| **1. `request_created`** | Edge Function persisted intent before calling SMTP/mailer API. | Row in `private.identity_replacement_email_dispatches` (`status = 'request_created'`). | **No** |
| **2. `provider_accepted`** | Mailer/SMTP API returned synchronous 2xx + non-null `provider_message_id`. | `status = 'provider_accepted'`, `provider_message_id IS NOT NULL`, `accepted_at IS NOT NULL`. | **No** *(API acceptance != inbox delivery)* |
| **3. `provider_delivered`** | Optional provider webhook confirmed SMTP handoff to recipient mail server. | `status = 'provider_delivered'`, `delivered_at IS NOT NULL`. | **No** *(SMTP handoff only — does NOT prove Inbox placement, absence of spam filtering, or read; superseded by `v4.3/FINAL_V43_EMAIL_TERMINOLOGY_CONSISTENCY.md`)* |
| **4. `user_email_verified`** | Tenant clicked verification link / completed OTP. | `auth.users.email_confirmed_at IS NOT NULL`. | **Yes (Authoritative)** |

---

## 3. Fail-Closed Backfill Rule When Dispatch Evidence Is Missing

- **`new_email_verification_pending`:** Only maps to `last_completed_step = 'email_dispatched'` if **`provider_accepted` (or `provider_delivered`) evidence exists**. If missing -> route to `recovery_required`, `last_completed_step = 'database_rebind_completed'`, `resume_state = 'email_dispatch_pending'`.
- **`activation_pending` with `email_confirmed_at IS NULL` (`T257` Fixed):**
  - If `provider_accepted` evidence exists -> `new_email_verification_pending`, `last_completed_step = 'email_dispatched'`, `resume_state = NULL`.
  - If `provider_accepted` evidence is **missing** -> `recovery_required`, `last_completed_step = 'database_rebind_completed'`, `resume_state = 'email_dispatch_pending'`.
