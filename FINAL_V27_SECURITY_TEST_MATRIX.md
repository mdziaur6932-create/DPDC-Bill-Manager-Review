# DPDC Bill Manager 2.0 — v2.7 Security Test Matrix (`T45` Updated & `T47`–`T62`)

**Project Root:** `D:\All APK\DPDC`  
**Status:** Specification-Only (Zero runtime execution yet — pending Phase B2/C).

---

## 1. Updated v2.6 Test (`T45`)
- **T45 (Corrected Fail-Closed):** Missing `private.user_session_controls` row for `auth.uid()` → `public.is_current_session_valid()` **MUST return `FALSE` (DENY)**.

---

## 2. Mandatory v2.7 Tests (`T47`–`T62`)

| ID | Test Case | Setup | Expected Outcome |
| :---: | :--- | :--- | :--- |
| **T47** | **Missing `user_session_controls` Row** | Authenticated user with valid `auth.sessions` row but no `user_session_controls` row | `is_current_session_valid()` returns `FALSE`; all RLS queries return 0 rows / denied. |
| **T48** | **Missing Control Row During Provisioning** | Simulate failure inserting `user_session_controls` inside `provision-tenant-account` | Transaction rolls back; `tenant_login_aliases` and `tenancies` are not activated. |
| **T49** | **Existing Account Backfill** | Pre-006 Owner account in `auth.users` before migration | Backfill inserts `min_session_created_at = '1970-01-01T00:00:00Z'`; Owner retains access. |
| **T50** | **Concurrent / Duplicate Control Row Init** | Two concurrent `on_auth_user_created` / provisioning inserts for same `auth_user_id` | `ON CONFLICT DO NOTHING` yields 1 row with no error. |
| **T51** | **Missing `auth_policy_config` Singleton** | Delete or omit `private.auth_policy_config` row | `is_current_session_valid()` returns `FALSE` (fail-closed DENY). |
| **T52** | **Unverified / Stale `auth_policy_config`** | `is_verified = FALSE` or checksum mismatch vs Dashboard config | `is_current_session_valid()` returns `FALSE`; CI/deployment gate blocks release. |
| **T53** | **Dashboard Timeout Changed Without Mirror** | CI/sync detects GoTrue config ≠ `private.auth_policy_config` `config_checksum` | Mismatch flagged; `is_verified` set `FALSE` until synchronized. |
| **T54** | **Valid Configuration Update** | Sync updates `inactivity_mode = 'enforced'`, `inactivity_timeout = '30m'`, `is_verified = TRUE` | Sessions idle > 30m are denied by `is_current_session_valid()`; active sessions pass. |
| **T55** | **Owner Session Invalidation After Password Change** | Owner changes password; old Access JWT is replayed | `min_session_created_at` updated; old Owner JWT is denied immediately. |
| **T56** | **Tenant Session Invalidation After Password Change** | Tenant changes password; old temp Access JWT is replayed | `min_session_created_at` updated; old Tenant JWT is denied immediately. |
| **T57** | **Global Suspension With Old JWT** | Admin triggers Global Suspension (`min_session_created_at = NOW()`, alias `'suspended'`, Auth ban) | Old JWT fails `is_current_session_valid()` immediately; both login methods fail. |
| **T58** | **Property-Scoped Suspension Isolation** | Suspend Tenant on Property 1 (`pm.status = 'suspended'`); Tenant also holds Property 2 | Property 1 queries return 0 rows; Property 2 access & login remain intact. |
| **T59** | **Direct PostgREST Access to All Sensitive Tenant Tables** | Old/unsetup JWT queries `bill_results`, `payments`, `meter_readings`, `tenancies`, `units`, `announcements` | Every table returns 0 rows / denied. |
| **T60** | **Direct Storage Access to Tenant Bill PDFs** | Tenant B or pre-password-change Tenant A requests `dpdc-bill-pdfs` object | `storage.objects` RLS denies signed URL / download. |
| **T61** | **Old JWT After Refresh-Token Revocation** | `signOut({ scope: 'others' })` + `min_session_created_at` cutoff | Old JWT is denied even before `exp`. |
| **T62** | **Newly Issued Session After Password Change** | Fresh session from `signInWithPassword` (`created_at >= min_session_created_at`) | Passes `is_current_session_valid()` & `has_completed_password_setup()`. |
