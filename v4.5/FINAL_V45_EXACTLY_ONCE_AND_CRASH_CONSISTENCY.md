# DPDC Bill Manager 2.0 — v4.5 Exactly-Once & Crash Consistency Specification

**Document Version:** `4.5` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Precise Guarantee Definitions (Never Used Interchangeably)

| Operation Class | Architecture | Actual Delivery / Effect Guarantee | Crash & Lost-Ack Handling |
| :--- | :--- | :--- | :--- |
| **A. Database-Only Business Effects** (e.g., updating `identity_replacement_email_dispatches` & logging audit event inside TX B) | Executed in the **same PostgreSQL transaction (TX B)** as the fenced `processing_state = 'succeeded'` CAS + unique idempotency keys. | **Exactly-once within one PostgreSQL transaction.** | Crash before TX B commit -> lease expires in 30s, retry re-runs cleanly; crash after TX B commit -> retry sees `'succeeded'` and returns `200 duplicate_ignored`. |
| **B. External Side Effects** (e.g., outbound email API or Supabase GoTrue Admin API) | **Transactional Outbox/Inbox:** Persist outbox intent (`request_created`, `dispatch_idempotency_key`) before HTTP call; pass `dispatch_idempotency_key` if provider supports it. | **At-least-once** externally; **effectively-once** only if provider enforces idempotency key; **NEVER cross-service exactly-once.** | Lost ack after external success -> outbox stays `request_created` -> `recovery_required` / provider reconciliation (`getUserById` / correlation lookup) before retry. |
