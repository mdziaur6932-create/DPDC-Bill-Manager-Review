# DPDC Bill Manager 2.0 — v2.8 Security Test Matrix (`T63`–`T78`)

**Project Root:** `D:\All APK\DPDC`  
**Execution Status:** **SPECIFICATION-ONLY** — Zero tests in `T01`–`T78` have been executed at runtime against PostgreSQL or Supabase yet. (Existing 1.0 Vitest/Playwright suite is separate.)

---

| ID | Test Case | Status | Expected Outcome |
| :---: | :--- | :---: | :--- |
| **T63** | **Invalid `pg_catalog.coalesce` / `pg_catalog.nullif` Detection** | Specified | CI SQL lint check rejects any `pg_catalog.coalesce` or `pg_catalog.nullif` in migrations. |
| **T64** | **PostgreSQL Compilation of `is_current_session_valid()`** | Specified | Function compiles cleanly on PostgreSQL 15+ under `SET search_path = ''`. |
| **T65** | **Auth Created, DB Provisioning Fails** | Specified | Compensating `auth.admin.deleteUser()` deletes new Auth user; `provisioning.compensated` logged. |
| **T66** | **Orphaned Auth Account Recovery** | Specified | If `deleteUser()` fails, orphaned user has 0 RLS access; retry links/resumes cleanly. |
| **T67** | **Trigger Failure During Auth User Creation** | Specified | `on_auth_user_created` error aborts `createUser`; zero partial DB rows left. |
| **T68** | **Duplicate Provisioning Retry** | Specified | Retrying lost-response provisioning reuses pending tenancy/invitation without duplicate rows. |
| **T69** | **Concurrent Provisioning (Same Gmail / User ID)** | Specified | Row/unique constraints allow 1 success and return clean conflict error to second caller. |
| **T70** | **DB Rollback After Partial Provisioning** | Specified | `provision_tenant_records()` rolls back atomically if `user_session_controls` or `tenant_invitations` insert fails. |
| **T71** | **Dashboard Config Changed Outside CI** | Specified | Reconciliation job detects `GET /v1/projects/{ref}/config/auth` mismatch → sets `is_verified = FALSE`. |
| **T72** | **Stale `auth_policy_config` Verification** | Specified | `updated_at` exceeding reconciliation SLA flags alert / `is_verified = FALSE`. |
| **T73** | **Incorrect `config_checksum`** | Specified | Sync verifier detects checksum mismatch and refuses to set `is_verified = TRUE`. |
| **T74** | **Configuration Version Rollback** | Specified | Rolling back Auth settings increments `config_version` monotonically (`v3 → v4`, never decremented). |
| **T75** | **Config Sync Interrupted Halfway** | Specified | `is_verified` remains `FALSE` from Step 1; sensitive access stays denied until Step 6 completes. |
| **T76** | **Access Denied While Config Unverified** | Specified | `is_current_session_valid()` returns `FALSE` for Owner & Tenant when `is_verified = FALSE`. |
| **T77** | **Successful Config Reconciliation** | Specified | Matching `GET /config/auth` checksum updates `config_version`, sets `is_verified = TRUE`. |
| **T78** | **Valid Session After Reconciliation** | Specified | Active session passes `is_current_session_valid()` immediately after `T77` completes. |
