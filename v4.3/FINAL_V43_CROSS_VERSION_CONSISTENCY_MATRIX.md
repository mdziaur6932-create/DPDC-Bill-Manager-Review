# DPDC Bill Manager 2.0 — v4.3 Cross-Version Consistency Matrix (`v2.2`–`v4.3`)

**Document Version:** `4.3` (Documentation-Only Audit — Phase B1 NOT Approved)

---

| Topic | Previous Decision (`v4.1`–`v4.2`) | Authoritative `v4.3` Decision | Superseded |
| :--- | :--- | :--- | :--- |
| **Index Step-7 Postcondition & Locks** | `v4.2` Step 7 omitted `indrelid`, `attname`, and `pg_get_expr`; mentioned advisory lock alongside `ACCESS EXCLUSIVE`. | Step 7 verifies all 7 `pg_catalog` conditions; `ACCESS EXCLUSIVE` suffices (no advisory lock); `lock_timeout`/`statement_timeout` set; zero `CONCURRENTLY`. | `v4.2/FINAL_V42_INDEX_MIGRATION_CONCURRENCY_SPEC.md` |
| **Email Delivery Terminology** | `v4.1` table marked `provider_delivered` as `Proves Delivery? = Yes`. | `provider_delivered` = SMTP handoff only (never Inbox placement or user-read proof); `auth.users.email_confirmed_at IS NOT NULL` is sole verification proof. | `v4.1/FINAL_V41_EMAIL_DISPATCH_EVIDENCE_SPEC.md` (`provider_delivered` cell) |
| **Webhook Event Schema** | `v4.2` required event-ID deduplication without full table schema. | Append-only `private.identity_replacement_email_webhook_events` (`UNIQUE (provider_name, provider_event_id)`), raw-body HMAC + rotation, `<= 300s` replay, metadata correlation. | Extends `v4.2/FINAL_V42_EMAIL_DISPATCH_GENERATION_BINDING.md` |
| **CHECK Preflight & Recovery** | `v4.2` defined `NULL`-safe `CHECK` without preflight separation. | Read-only `NULL`/invalid-combo/duplicate preflight separating repairable vs ambiguous rows; `SET NOT NULL` rollback & safe `NOT VALID` -> `VALIDATE` swap. | Extends `v4.2/FINAL_V42_CHECK_CONSTRAINT_NULL_SEMANTICS.md` |
| **Private Schema Inventory** | `v4.2` used `etc.` in table/function summaries. | Exhaustive enumeration of all 25 `001`–`005` tables, 27 table policies, 4 storage policies, 3 functions, 2 triggers, plus all planned `006`/`007` objects & live gates. | `v4.2/FINAL_V42_PRIVATE_SCHEMA_DEPENDENCY_INVENTORY.md` |
