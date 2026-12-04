# DPDC Bill Manager 2.0 — v3.0 Security Test Matrix (`T95`–`T108`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.0` (**SPECIFICATION-ONLY** — Phase B1 NOT Approved; Zero Runtime/SQL Execution Claimed)

> **Important Status Notice:** All test cases `T95`–`T108` below are **SPECIFICATION-ONLY** verification requirements to be implemented and executed in Phase B1+. None have been executed yet.

---

## v3.0 Security Test Cases (`T95`–`T108`)

| Test ID | Category | Scenario & Precondition | Expected Result (Specification-Only) |
| :--- | :--- | :--- | :--- |
| **T95** | Credential Rotation Saga | `auth.admin.updateUserById()` succeeds, then DB RPC #2 fails before commit | `credential_rotation_attempts` does not reach `'completed'`; old invitation remains intact; retry generates fresh `tempPassword2`, updates Auth, and commits DB RPC #2 atomically. |
| **T96** | Credential Rotation Saga | DB RPC #2 commits, HTTP response drops before Owner UI receives `newTempPassword` | No plaintext password in DB/logs; Owner triggers **Rotate & Reissue** with new `idempotency_key`, rotating to `tempPassword2`, revoking prior sessions, and replacing invitation hash. |
| **T97** | Credential Rotation Saga | Two concurrent Owner retries with same or different `idempotency_key` | `SELECT ... FOR UPDATE` + `credential_rotation_attempts` returns `409 Conflict` for second caller; only 1 valid password & invitation exist. |
| **T98** | Credential Rotation Saga | Retry invoked for active multi-property user (`must_change_password = FALSE`) | `credential_rotation_attempts` records `'aborted_active_user'`; `auth.admin.updateUserById()` is **never** called; permanent password untouched; only new invitation issued. |
| **T99** | Admin Session Revocation | Edge Function performs global session revocation during credential rotation | `SECURITY DEFINER` RPC sets `min_session_created_at = pg_catalog.now()` AND executes `DELETE FROM auth.sessions WHERE user_id = p_auth_user_id` atomically; old Access JWT & refresh tokens fail immediately. |
| **T100** | Freshness Governance | Attempt to set `max_verification_age` to `'1 minute'` or `'30 days'` | Rejected by `private.auth_policy_config` `CHECK` constraint (`>= 5 minutes AND <= 24 hours`); non-`service_role` caller rejected by `REVOKE ALL`. |
| **T101** | Freshness Boundary (`<=`) | `pg_catalog.now()` equals `last_verified_at + max_verification_age` (exact boundary) | `public.is_current_session_valid()` returns **`FALSE`** (fail-closed on `<=`). |
| **T102** | Freshness Reconciliation Outage | Scheduled reconciliation job disabled/failing beyond `max_verification_age` | All RLS-protected Owner, Tenant, Manager, and Storage queries fail closed (`FALSE`) until job succeeds and logs `security.auth_config_verified`. |
| **T103** | Freshness Restoration | Drift detected (`is_verified = FALSE`), config restored via Management API, job re-run | Parity passes -> `last_verified_at = pg_catalog.now()`, `is_verified = TRUE` -> `is_current_session_valid()` returns `TRUE`. |
| **T104** | PIM Zero Regression (1.0 Owner) | Existing 1.0 Owner migrated via `006` backfill accesses `personal_information`, `dpdc-attachments`, `dpdc-backups` | Backfilled `owner_memberships (status = 'active')` allows full private own-vault access with zero regression. |
| **T105** | PIM Scope (Tenant-Only) | Tenant-only user attempts `INSERT`/`SELECT` on `personal_information` or `dpdc-attachments` under own `auth.uid()` | **DENIED** (`is_active_owner()` is `FALSE`; no `owner_memberships` row). |
| **T106** | PIM Scope (Manager-Only) | Manager-only user attempts `INSERT`/`SELECT` on `personal_information` or `dpdc-backups` | **DENIED** (no `owner_memberships` row). |
| **T107** | PIM Scope (Multi-Property User) | User is Owner of Property A (`owner_memberships = 'active'`) and Tenant of Property B | Can access **only** own PIM vault (`auth.uid() = user_id`); zero access to Property B Owner's PIM or backups. |
| **T108** | PIM Scope (Suspended Owner) | Owner has `owner_memberships.status = 'suspended'` | **DENIED** on all PIM tables, `dpdc-attachments`, and `dpdc-backups`. |
