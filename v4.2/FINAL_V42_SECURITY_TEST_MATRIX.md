# DPDC Bill Manager 2.0 — v4.2 Security Test Matrix (`T293`–`T312`)

**Document Version:** `4.2` (**SPECIFICATION-ONLY — NOT EXECUTED**; 0 Tests Executed; Phase B1 NOT Approved)

---

## v4.2 Security Test Cases (`T293`–`T312`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T293** | `CHECK` `NULL` Semantics | Attempt `INSERT` with `state = NULL` (even if `NOT NULL` dropped in test) | **REJECTED** by `state IS NOT NULL` in `chk_saga_state_step_resume_valid`. |
| **T294** | `CHECK` `NULL` Semantics | Attempt `INSERT` with `last_completed_step = NULL` | **REJECTED** by `last_completed_step IS NOT NULL` and `COALESCE(..., FALSE)` (never evaluates to `NULL`). |
| **T295** | `CHECK` `NULL` Semantics | Attempt `INSERT` with `state = 'recovery_required'` and `resume_state = NULL` | **REJECTED** by `COALESCE(..., FALSE)`. |
| **T296** | `CHECK` Invalid Combinations | Attempt invalid `(state, last_completed_step, resume_state)` for every one of the 15 canonical states | **ALL REJECTED** (`FALSE`). |
| **T297** | `CHECK` Safe Swap | Migrate existing `chk_saga_state_step_resume_valid` using `NOT VALID` -> `VALIDATE CONSTRAINT` -> swap | Zero unprotected window; existing valid rows preserved. |
| **T298** | Delivery Semantics | `provider_delivered` webhook received while `auth.users.email_confirmed_at IS NULL` | Saga remains in `new_email_verification_pending` (never promoted to `activation_pending`). |
| **T299** | Webhook Auth & Replay | Unsigned or expired-timestamp (`> 300s`) or replayed delivery webhook sent | **REJECTED** (`401`/`409`) before updating `identity_replacement_email_dispatches`. |
| **T300** | Duplicate Webhook | Identical valid `provider_delivered` webhook delivered twice for same `provider_message_id` | Second call is an idempotent no-op (`200`). |
| **T301** | Out-of-Order Webhook | `provider_delivered` arrives while row is `'request_created'` (before `'provider_accepted'` commit) | Verifies `saga_id` + `generation` + normalized email match and sets `accepted_at = COALESCE(accepted_at, delivered_at)`. |
| **T302** | Stale-Generation Webhook | Webhook arrives for `generation = 1` when Saga is at `generation = 2` | Marked `'superseded'`; **never** advances `generation = 2`. |
| **T303** | Wrong-Recipient Webhook | Webhook recipient email differs from `auth.users(new_auth_user_id).email` | **REJECTED** and logged (`security.email_dispatch_recipient_mismatch`). |
| **T304** | `provider_message_id` Collision | Second dispatch attempts to reuse an existing non-null `provider_message_id` | **REJECTED** by `UNIQUE (provider_message_id) WHERE provider_message_id IS NOT NULL`. |
| **T305** | Index Concurrency Lock | Concurrent `INSERT` into `private.identity_replacement_sagas` during index validation/repair TX | Blocked by `ACCESS EXCLUSIVE` lock until repair + post-create verification commit. |
| **T306** | Index Post-Create Verify | Post-create `pg_catalog` check runs before commit | Asserts `indisunique`, `indisvalid`, `indisready`, `indnatts = 1`, exact predicate. |
| **T307** | Index Duplicate Abort | Duplicate active Saga rows exist when repair runs | **FAILS CLOSED (`RAISE EXCEPTION`)** before dropping/recreating index. |
| **T308** | Private Inventory (Owner) | Valid Owner queries all `public` tables, PIM, `dpdc-attachments`, `dpdc-backups` with `private` revoked | **ALLOWED** via `public.*` `SECURITY DEFINER` helpers. |
| **T309** | Private Inventory (Tenant) | Valid Tenant queries own published `bill_results` & `dpdc-bill-pdfs` with `private` revoked | **ALLOWED**; PIM/backups/recharges **DENIED**. |
| **T310** | Private Inventory (Orphan/Suspended) | Orphan or suspended account attempts any table, Storage, or `private.*` RPC | **DENIED**. |
| **T311** | Private Inventory (Revoked Session) | Session with `is_permanently_revoked = TRUE` or `rotation_pending = TRUE` attempts REST/Storage/Edge | **DENIED** by `public.is_current_session_valid()`. |
| **T312** | Direct `private` Function Call | `authenticated` client invokes any `private.*` RPC directly | **DENIED** (`USAGE ON SCHEMA private` & `EXECUTE` revoked). |
