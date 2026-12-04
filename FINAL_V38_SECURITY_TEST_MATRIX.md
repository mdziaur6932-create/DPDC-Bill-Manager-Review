# DPDC Bill Manager 2.0 — v3.8 Security Test Matrix (`T221`–`T236`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.8` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **Status Notice:** Every test case `T221`–`T236` below is **SPECIFICATION-ONLY — NOT EXECUTED**.

---

## v3.8 Security Test Cases (`T221`–`T236`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T221** | Verification Provider | `auth.resend({ type: 'signup' })` vs `generateLink({ type: 'signup' })` on user created via `createUser({ email_confirm: false })` | Dispatches valid verification link without creating a second `auth.users` row (live verification gate in Phase B1). |
| **T222** | Redirect Allowlist | Verification dispatch called with non-allowlisted `redirectTo` URL | Rejected by Supabase URL allowlist / server-side validation. |
| **T223** | Canonical Saga Constraint | Insert/transition Saga to `email_dispatch_pending` | Permitted by canonical `CHECK` constraint; invalid state names rejected. |
| **T224** | Resume Tracking | Crash occurs after `database_rebind_completed` during `email_dispatch_pending` | `last_completed_step = 'database_rebind_completed'`, `resume_state = 'email_dispatch_pending'`; recovery resumes email dispatch only. |
| **T225** | Invalid Transitions | Attempt transition out of `completed` or `permanently_failed`, or skip `old_identity_locked` | **REJECTED** by Saga transition guard / DB CAS. |
| **T226** | Concurrent Owners | Two Owners trigger Saga resume/transition concurrently | `FOR UPDATE` + `uniq_active_identity_replacement` allows 1, rejects 2nd with `409 Conflict`. |
| **T227** | Lost Response Reissue | `database_rebind_completed` succeeded, HTTP response lost; Owner triggers reissue on `new_auth_user_id` | Commits `rotation_pending = TRUE` pre-Auth; synchronous `updateUserById()` rotates temp password & `activation_token_hash`, clears `rotation_pending` on commit. |
| **T228** | Reissue Auth Timeout | `updateUserById(new_auth_user_id)` times out (`auth_result_unknown`) during lost-response reissue | Does **NOT** clear `rotation_pending` or reuse `new_auth_user_id`; escalates to fresh Identity Replacement Saga (`new_auth_user_id_2`). |
| **T229** | Lookup RPC Privileges | `anon`, `authenticated`, or `PUBLIC` attempts to execute `private.find_auth_user_by_saga_correlation()` | **DENIED** (`REVOKE ALL`; `GRANT EXECUTE TO service_role` only + `auth.role()` guard). |
| **T230** | Lookup RPC Input Guard | `find_auth_user_by_saga_correlation()` called with `NULL` / empty email, `NULL` `saga_id`, or `gen < 1` | Safely rejected / returns zero match without enumerating users. |
| **T231** | Lookup RPC Data Minimization | `service_role` calls `find_auth_user_by_saga_correlation()` | Returns **only** `(matched_auth_user_id, match_count)`; zero email, password, or metadata leakage. |
| **T232** | Lookup RPC Exact Correlation | `auth.users` has matching email but different `raw_app_meta_data.dpdc_saga_id` | Returns `(NULL, 0)` (no match); never returns unrelated user's UUID. |
| **T233** | Cross-Version Consistency | Verify `email_dispatch_pending` -> `new_email_verification_pending` -> `activation_pending` across v3.6–v3.8 | Zero state-name or transition mismatches. |
| **T234** | Replay & Binding | Replay consumed `activation_token` or use token from `gen 1` against `gen 2` | **REJECTED** (`activation_token_used_at IS NOT NULL` / generation mismatch). |
| **T235** | Old Identity Isolation | `old_auth_user_id` checked after v3.8 Saga completion | `is_permanently_revoked = TRUE`; zero access across PostgREST, RLS, Storage, Edge Functions. |
| **T236** | Passwordless-First Option | Optional onboarding sets permanent password via verified Gmail + `activation_token` | Zero Owner-relayed plaintext temporary password needed. |
