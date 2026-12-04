# DPDC Bill Manager 2.0 — v2.9 Security Test Matrix (`T79`–`T94`)

**Project Root:** `D:\All APK\DPDC`  
**Execution Status:** **SPECIFICATION-ONLY** — Zero runtime or SQL tests in `T01`–`T94` have been executed yet.

---

| ID | Test Case | Status | Expected Outcome |
| :---: | :--- | :---: | :--- |
| **T79** | **Trigger-Created `user_session_controls` + Failed Provisioning** | Specified | `auth.users`, `public.users`, and `user_session_controls` exist temporarily, compensating `deleteUser()` removes them; if `deleteUser()` fails, orphan is logged. |
| **T80** | **Orphaned Auth User Attempting Owner Access** | Specified | Orphaned user querying `properties`, `floors`, `units`, `owner_memberships`, `personal_information` receives 0 rows / denied. |
| **T81** | **Orphaned Auth User Attempting Tenant Access** | Specified | Orphaned user querying `tenancies`, `bill_results`, `payments`, `meter_readings` receives 0 rows / denied. |
| **T82** | **Orphaned Auth User Attempting Storage Access** | Specified | Orphaned user uploading/reading `dpdc-attachments`, `dpdc-backups`, or `dpdc-bill-pdfs` is denied by `storage.objects` RLS. |
| **T83** | **Trigger Failure During Auth User Creation** | Specified | Simulated `on_auth_user_created` exception aborts `auth.admin.createUser()`; zero partial rows left. |
| **T84** | **Lost-Response Retry With New Temporary Credential** | Specified | Retry rotates `newTempPassword` via `updateUserById()`, sets new 72h expiry, cancels old invitation, issues new token, displays once. |
| **T85** | **Previous Temporary Credential Rejected After Rotation** | Specified | Signing in with the first temporary password after `T84` fails with generic `Invalid login credentials`. |
| **T86** | **Concurrent Credential Retry** | Specified | Two simultaneous retries lock via `FOR UPDATE`; only 1 credential rotation + invitation succeeds cleanly without duplicate active tokens. |
| **T87** | **Existing Auth User Linked to Another Property** | Specified | Provisioning existing Tenant/Owner on Property 2 does NOT overwrite their permanent password; issues invitation link only. |
| **T88** | **Config Stale While `is_verified = TRUE`** | Specified | `last_verified_at + max_verification_age < NOW()` with `is_verified = TRUE` → `is_current_session_valid()` returns **`FALSE`**. |
| **T89** | **Dashboard Setting Changed Before Scheduled Sync** | Specified | Window bounded strictly by `max_verification_age`; next reconciliation detects mismatch and sets `is_verified = FALSE`. |
| **T90** | **Management API Unavailable** | Specified | Sync job fails cleanly without renewing `last_verified_at`; once `max_verification_age` elapses, access fails CLOSED. |
| **T91** | **Invalid Management API Token** | Specified | Sync job receives `401/403`, sets `is_verified = FALSE`, logs alert; RLS denies access. |
| **T92** | **Interrupted Reconciliation** | Specified | Step 1 set `is_verified = FALSE`; interruption leaves `is_verified = FALSE` (fail-closed). |
| **T93** | **Stale Config Denied by Database Helper** | Specified | Direct PostgREST query with stale `last_verified_at` returns 0 rows / denied. |
| **T94** | **Valid Config Renewed & Access Restored** | Specified | Successful `GET /config/auth` parity check updates `last_verified_at = NOW()`, `is_verified = TRUE`; valid session passes RLS. |
