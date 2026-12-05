# DPDC Bill Manager 2.0 — v4.2 Cross-Version Consistency Matrix (`v2.2`–`v4.2`)

**Document Version:** `4.2` (Documentation-Only Audit — Phase B1 NOT Approved)

---

| Topic | Previous Decision (`v2.2`–`v4.1`) | Authoritative `v4.2` Decision | Superseded |
| :--- | :--- | :--- | :--- |
| **`CHECK` Constraint `NULL` Semantics** | `v4.1` `CASE` without `COALESCE(..., FALSE)` could evaluate to `NULL` if `last_completed_step` were `NULL`. | Column `NOT NULL` + `state IS NOT NULL AND last_completed_step IS NOT NULL AND COALESCE(CASE ..., FALSE)` + `NOT VALID` -> `VALIDATE` -> swap. | `v4.1` `FINAL_V41_COMPLETE_SAGA_CHECK_CONSTRAINT_SPEC.md` |
| **Email Provider Delivery Semantics** | `v4.1` needed explicit disclaimer that `provider_delivered` != Inbox/read. | `provider_delivered` proves mail-server handoff only (never Inbox or read); `auth.users.email_confirmed_at IS NOT NULL` is sole verification proof. | Clarifies `v4.1` `FINAL_V41_EMAIL_DISPATCH_EVIDENCE_SPEC.md` |
| **Email Dispatch Generation Binding** | `v4.1` lacked full uniqueness & webhook security rules. | `private.identity_replacement_email_dispatches` bound to `(saga_id, generation, new_auth_user_id, normalized_email, dispatch_idempotency_key, provider_message_id)` + HMAC webhook verification + stale-generation rejection. | Extends `v4.1` `FINAL_V41_EMAIL_DISPATCH_EVIDENCE_SPEC.md` |
| **Index Migration Concurrency** | `v4.1` lacked explicit table-lock & post-create verification order. | 8-step `LOCK TABLE ... IN ACCESS EXCLUSIVE MODE` + duplicate check + repair + post-create `pg_catalog` verification inside single TX. | Extends `v4.1` `FINAL_V41_POSTGRESQL_INDEX_VALIDATION_SPEC.md` |
| **`private` Schema & RLS Inventory** | `v4.1` summarized dependencies. | Full object-by-object inventory of RLS, Storage, `public` helpers, `private` RPCs, triggers, Edge Functions, owners, grants, and `search_path`. | Extends `v4.1` `FINAL_V41_PRIVATE_SCHEMA_RLS_PRIVILEGE_AUDIT.md` |
