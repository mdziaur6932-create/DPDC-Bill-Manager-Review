# DPDC Bill Manager 2.0 — v4.1 Security Test Matrix (`T273`–`T292`)

**Document Version:** `4.1` (**SPECIFICATION-ONLY — NOT EXECUTED**; 0 Tests Executed; Phase B1 NOT Approved)

---

## v4.1 Security Test Cases (`T273`–`T292`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T273** | Email Dispatch Evidence | Saga in `new_email_verification_pending` with `database_rebind_completed` DB evidence but **no** `provider_accepted` row | Backfill routes to `recovery_required` (`last_completed_step = 'database_rebind_completed'`, `resume_state = 'email_dispatch_pending'`); never fabricates `'email_dispatched'`. |
| **T274** | Email Dispatch Duplicate | Retry triggered when `provider_accepted` already exists for current generation | Deduplicates / rate-limits resend; never creates second `auth.users` row. |
| **T275** | Email Dispatch Delayed/Webhook | `provider_accepted` recorded, `provider_delivered` delayed, `email_confirmed_at IS NULL` | Saga remains in `new_email_verification_pending` (not `activation_pending`); never treats API 2xx as inbox delivery. |
| **T276** | Email Dispatch Unknown | Mailer HTTP call times out (`request_created` only, no `provider_accepted`) | Saga transitions to `recovery_required` (`resume_state = 'email_dispatch_pending'`). |
| **T277** | `resume_state` Consistency | `old_identity_locked` evidence missing during backfill | Sets `recovery_required`, `last_completed_step = 'requested'`, `resume_state = 'old_identity_lock_pending'`. |
| **T278** | RLS & `private` Revoke (Owner) | `REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated` active; valid Owner queries `properties`, `personal_information`, `dpdc-attachments` | **ALLOWED** — `public.*` `SECURITY DEFINER` helpers read `private.*` as `postgres`. |
| **T279** | RLS & `private` Revoke (Tenant) | `private` revoked from `authenticated`; valid active Tenant queries own published `bill_results` & `dpdc-bill-pdfs` | **ALLOWED** via `public.can_access_tenancy()`. |
| **T280** | RLS & `private` Revoke (Suspended/Revoked) | Suspended or `is_permanently_revoked = TRUE` session attempts Owner/Tenant/Storage/PIM query | **DENIED** by `public.is_current_session_valid()`. |
| **T281** | Sensitive `private.*` RPCs | `authenticated` / `anon` attempts `private.find_auth_user_by_saga_correlation()` or `private.set_auth_policy_max_age()` | **DENIED** (`USAGE ON SCHEMA private` revoked + `EXECUTE` revoked + `auth.role()` guard). |
| **T282** | PIM & Storage Isolation | Tenant or Orphan attempts `personal_information`, `dpdc-attachments`, or `dpdc-backups` | **DENIED** (`public.is_active_owner()` = `FALSE`). |
| **T283** | Index Validation (Unrelated Table) | An index named `uniq_active_identity_replacement` exists on a **different** table | **FAILS CLOSED (`RAISE EXCEPTION`)** — never drops an unrelated index. |
| **T284** | Index Validation (Wrong Column/Order) | Existing index on `identity_replacement_sagas` indexes `(new_auth_user_id)` or `(old_auth_user_id, generation)` | Detected by `pg_attribute` / `indnatts` check, safely dropped & recreated (if 0 duplicates). |
| **T285** | Index Validation (`NULL` Prevention) | Attempt to alter `old_auth_user_id` nullable or run index validator with nullable column | **FAILS CLOSED (`RAISE EXCEPTION`)** on `attnotnull IS NOT TRUE`. |
| **T286** | Index Validation (Invalid/Not Ready) | Existing index has `indisvalid = FALSE` or `indisready = FALSE` | Detected and repaired (if 0 duplicates) or fails closed if duplicates exist. |
| **T287** | Complete `CHECK` (Terminal Resume) | Attempt `UPDATE` setting `state = 'completed'` with `resume_state = 'email_dispatch_pending'` | **REJECTED** by `chk_saga_state_step_resume_valid`. |
| **T288** | Complete `CHECK` (Invalid `recovery_required`) | Attempt `state = 'recovery_required'` with `last_completed_step = 'completed'` or `resume_state = 'completed'` | **REJECTED** by `chk_saga_state_step_resume_valid`. |
| **T289** | Complete `CHECK` (In-Flight Mismatch) | Attempt `state = 'database_rebind_pending'` with `last_completed_step = 'old_email_released'` | **REJECTED** by `chk_saga_state_step_resume_valid`. |
| **T290** | Complete `CHECK` (`compensation_required`) | Attempt `state = 'compensation_required'` with `resume_state IS NULL` | **REJECTED** by `chk_saga_state_step_resume_valid`. |
| **T291** | Credential Recovery (`rotation_pending`) | Confirmed Auth 200 + DB rollback, or unknown Auth/DB outcome | `rotation_pending` never cleared without verified completion; unknown outcome escalates to `new_auth_user_id_2`. |
| **T292** | `T257` Regression Check | `activation_pending` with `email_confirmed_at IS NULL` and **no** `provider_accepted` evidence | Routes to `recovery_required` (`resume_state = 'email_dispatch_pending'`), never `'email_dispatched'`. |
