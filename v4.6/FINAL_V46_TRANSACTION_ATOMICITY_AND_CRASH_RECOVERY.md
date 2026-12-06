# DPDC Bill Manager 2.0 — v4.6 Transaction Atomicity & Crash Recovery

**Document Version:** `4.6` (Documentation-Only Specification — Phase B1 NOT Approved)

> **SUPERSEDED IN PART BY `v4.7`:** References in Section 1 to `now()` and "7-predicate CAS" are superseded by single-captured `pg_catalog.clock_timestamp()` (`v4.7/FINAL_V47_CLOCK_TIMESTAMP_AND_LEASE_SEMANTICS.md`) and **8-Condition Completion CAS** (`v4.7/FINAL_V47_EIGHT_CONDITION_COMPLETION_CAS.md`).

---

## 1. TX B Atomicity (Database-Only Business Effects)

1. Lock/validate current fencing (`lease_token`, `lease_generation`, `lease_owner_worker_id`, `lease_expires_at > now()`, `now() <= max_processing_deadline`).
2. Apply database-only business effects (e.g., recording `provider_delivered_at` in `identity_replacement_email_dispatches`, audit log).
3. Update `processing_state = 'succeeded'` via the 7-predicate CAS.
4. If CAS updates `0` rows -> `RAISE EXCEPTION` -> **100% of TX B database effects roll back atomically**.

---

## 2. Four Distinct Guarantee Boundaries & Unknown-Outcome Rule

| Guarantee Class | Exact Scope | Safe Recovery When Unavailable |
| :--- | :--- | :--- |
| **1. Exactly-once within one PostgreSQL TX** | DB-only effects + `'succeeded'` CAS inside TX B. | Automatic retry after lease expiry. |
| **2. At-least-once external delivery** | Outbound email API / GoTrue Admin API without idempotency keys. | Persist outbox intent first; never claim cross-service exactly-once. |
| **3. Effectively-once external effects** | External provider enforcing `dispatch_idempotency_key`. | Retry with same `dispatch_idempotency_key`. |
| **4. Unknown external outcome (ack lost)** | External API may have succeeded remotely. | **Do NOT blindly retry!** Reconcile via `getUserById` / `find_auth_user_by_saga_correlation` / provider lookup; if reconciliation is unavailable, stay in `recovery_required` or escalate to Identity Replacement (`new_auth_user_id_2`). |
