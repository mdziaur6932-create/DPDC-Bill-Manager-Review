# DPDC Bill Manager 2.0 — v3.7 Security Test Matrix (`T203`–`T220`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **Status Notice:** Every test case `T203`–`T220` below is **SPECIFICATION-ONLY — NOT EXECUTED**.

---

## v3.7 Security Test Cases (`T203`–`T220`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T203** | Email Delivery | `createUser({ email_confirm: false })` followed by verification dispatch (`resend` or `generateLink` + mailer) | Exactly 1 `new_auth_user_id` created; genuine verification email sent; `inviteUserByEmail()` not called. |
| **T204** | Email Verification Gate | Tenant attempts `accept_tenant_invitation()` or password setup while `email_confirmed_at IS NULL` | **REJECTED** — `email_confirmed_at IS NOT NULL` enforced server-side; client `email_verified` ignored. |
| **T205** | Token Binding | Activation token from `saga_id` / `gen` used against different `auth_user_id` or older generation | **REJECTED** by atomic `(new_auth_user_id, saga_id, generation)` CAS check. |
| **T206** | Token Replay | Same `activation_token` submitted twice concurrently or sequentially | First consumes (`activation_token_used_at` set); second rejected (`409` / `403`). |
| **T207** | Discovery (1 Match) | `createUser` timed out remotely; recovery lookup finds 1 match with matching `email` + `app_metadata.dpdc_saga_id` + `dpdc_saga_gen` | Binds `new_auth_user_id` and resumes DB rebind without creating a second Auth user. |
| **T208** | Discovery (0 Matches) | Complete lookup confirms 0 matching Auth users | Executes `createUser()` once under `FOR UPDATE` + `uniq_active_identity_replacement`. |
| **T209** | Discovery (Multiple Matches) | Lookup returns `> 1` candidate users | Saga transitions to `permanently_failed`; zero automatic selection. |
| **T210** | Discovery (Lookup Unavailable / Incomplete Pagination) | Auth lookup errors or `listUsers` pagination is truncated | Saga stays in `recovery_required`; **never** calls `createUser()`. |
| **T211** | Discovery (Unrelated Account) | Matching email exists in `auth.users` without matching `app_metadata.dpdc_saga_id` | **HALTS** (`permanently_failed`); never hijacks unrelated account. |
| **T212** | Concurrent Retries | Two Owners retry discovery/recovery simultaneously | `FOR UPDATE` + `uniq_active_identity_replacement` allows 1, rejects 2nd with `409`. |
| **T213** | Email Release Lost Response | `updateUserById(old, revoked+...)` succeeds remotely, HTTP response lost | Retry calls `getUserById(old)` and advances directly to `old_email_released`. |
| **T214** | Email Dispatch Failure | Email dispatch fails after DB rebind (`database_rebind_completed`) | Saga stays in `new_email_verification_pending` / `recovery_required`; retry resends email only (no second `createUser`). |
| **T215** | Expired Token | Delivered verification/activation token expires before use | **REJECTED**; Owner re-issues fresh token bound to new generation. |
| **T216** | Partial Onboarding Failure | Gmail verified, `accept_tenant_invitation` or `complete-tenant-password-setup` fails | `must_change_password = TRUE` keeps all Tenant business data blocked until retry completes. |
| **T217** | Compensation Delete Failure | Owner aborts pre-rebind and `deleteUser(new_auth_user_id)` fails | Marked `permanently_failed`; `new` has zero DB memberships; `old` stays `is_permanently_revoked = TRUE`. |
| **T218** | DB Rebind Lost Response | DB rebind commits, HTTP response lost before Owner gets `tempPassword_New` | Plaintext password never stored; Owner reissues credential on `new_auth_user_id` without creating a second Auth user. |
| **T219** | Old Isolation & History | Verify `old_auth_user_id` isolation & `bill_results`/`payments`/`audit_logs` after v3.7 recovery | `old` 100% denied (`is_permanently_revoked = TRUE`); financial & audit history 100% intact. |
| **T220** | Custom SMTP Requirement | Verification email dispatch tested without Custom SMTP vs with Custom SMTP | Built-in SMTP restriction documented; production requires Custom SMTP or `generateLink` + transactional mailer. |
