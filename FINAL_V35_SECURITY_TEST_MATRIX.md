# DPDC Bill Manager 2.0 — v3.5 Security Test Matrix (`T174`–`T184`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.5` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **Status Notice:** Every test case `T174`–`T184` below is **SPECIFICATION-ONLY — NOT EXECUTED**.

---

## v3.5 Security Test Cases (`T174`–`T184`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T174** | Post-Activation Race | Worker A (`pw_A`) enters `auth_result_unknown`; Tenant replaced with `auth_user_id_new` and completes activation (`must_change_password = FALSE`) | Delayed Worker A request hits `auth_user_id_old` only; `auth_user_id_new` password is **unaffected**. |
| **T175** | Post-Activation Login | Person knowing `pw_A` attempts new login after activation | Login on `auth_user_id_old` fails (banned + `is_permanently_revoked = TRUE`); login on `auth_user_id_new` with `pw_A` fails (password never set to `pw_A`). |
| **T176** | Identity Isolation | Old identity (`auth_user_id_old`) attempts PostgREST `SELECT` after identity replacement | **DENIED** — `is_permanently_revoked = TRUE` in `is_current_session_valid()` + zero `property_memberships` / `tenancies`. |
| **T177** | Identity Isolation | Old identity (`auth_user_id_old`) attempts `dpdc-bill-pdfs` or `dpdc-attachments` Storage access | **DENIED** by `storage.objects` RLS (`is_current_session_valid()` + `can_access_tenancy()`). |
| **T178** | Identity Isolation | Old identity (`auth_user_id_old`) attempts Edge Function call | **DENIED** server-side (`is_current_session_valid()` / `can_access_tenancy()`). |
| **T179** | Token Replay | Replay of old `tenant_invitations` token or old `activation_token` from previous generation / old identity | **REJECTED** (`status = 'cancelled'` / generation mismatch / `activation_token_used_at IS NOT NULL`). |
| **T180** | Activation Concurrency | Concurrent activation and credential recovery / rotation for same account | Serialized by `FOR UPDATE` + `rotation_pending` / `activation_token_used_at IS NULL` CAS; only one succeeds. |
| **T181** | Signed URL | Previously issued 60s signed URL downloaded after `auth.sessions` revocation | Honest behavior: download succeeds **only within remaining 60s TTL** (bypasses RLS by Supabase design); fails after 60s expiry, and new URL generation is **DENIED**. |
| **T182** | Offline Cache | Disconnected device holds Dexie Tenant cache after identity replacement (`auth_user_id_old` -> `auth_user_id_new`) | Cannot be remotely wiped while offline; purged locally when device reconnects and `auth_user_id_old` session fails. |
| **T183** | Membership Revocation | Inspect DB after identity replacement | `auth_user_id_old` retains **zero** active `property_memberships`, **zero** `tenancies`, and `is_permanently_revoked = TRUE`. |
| **T184** | Audit & Billing Integrity | Inspect `audit_logs`, `bill_results`, `payments`, and `properties` after identity replacement | `audit_logs` (`provisioning.identity_replaced`) and all `bill_results`/`payments`/`properties` ownership remain 100% intact. |
