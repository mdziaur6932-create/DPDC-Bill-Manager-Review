# DPDC Bill Manager 2.0 — Tenant Access, Password Enforcement & Session Isolation (v2.2)

**Project Root:** `D:\All APK\DPDC`  
**Mode:** Documentation-Only Specification.

---

## 1. Server-Side Mandatory Password Change Enforcement (`must_change_password`)

Client-side React routing (`ForcePasswordChangeScreen`) is **UI convenience only**. Server-side enforcement works across **both** Method A (User ID + Password) and Method B (Gmail + Password):

1. **Helper Function `public.has_completed_password_setup() RETURNS BOOLEAN`** (`SECURITY DEFINER`, `SET search_path = ''`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated`):
   - **Session Validity Gate (`v2.7`):** Calls `public.is_current_session_valid()` first (fail-closed if `auth.sessions` row, `user_session_controls` row, or verified `auth_policy_config` row is missing/invalid).
   - Queries `private.tenant_login_aliases` for `auth_user_id = auth.uid()`.
   - If a row exists and `must_change_password = TRUE`, returns **`FALSE`** (blocks all Tenant RLS data queries and Storage bill PDF access; `accept_tenant_invitation` remains narrowly scoped for onboarding per `v2.3`).
   - If `public.is_current_session_valid()` is `TRUE` AND (`no alias row exists` OR `must_change_password = FALSE`), returns **`TRUE`**.
2. **RLS Enforcement:** All Tenant `SELECT` policies (on `tenancies`, `units`, `floors`, `properties`, `meters`, `meter_readings`, `bill_results`, `bill_line_items`, `bill_revisions`, `payments`, `announcements`, `storage.objects`) include `AND public.has_completed_password_setup()`. Direct `curl` / REST calls with a valid JWT before password change receive **0 rows / permission denied**.
3. **Verified Completion *(v2.5 Updated)*:** Client submits `{ current_temporary_password, new_password }` to `complete-first-login-password-change` Edge Function, which follows the atomic `v2.5` sequence (`FINAL_V25_PASSWORD_CHANGE_WORKFLOW_CORRECTION.md`): verifies `current_temporary_password`, updates `auth.users`, issues `new_session`, atomically sets `private.user_session_controls.min_session_created_at = new_session.created_at` + `must_change_password = FALSE`, and revokes prior sessions (`scope: 'others'`), while `public.is_current_session_valid()` blocks all pre-change JWTs immediately at RLS.

---

## 2. Property-Scoped Tenant Suspension vs Global Account Suspension

A single `auth.users.id` may be a Tenant on Property 1, an active Tenant on Property 2, and an Owner on Property 3:

| Suspension Type | Target Table & Column | Effect on Other Properties | Effect on Login Methods |
| :--- | :--- | :--- | :--- |
| **Property-Scoped Suspension** | `public.property_memberships.status = 'suspended'` (for specific `property_id` & `user_id`) | **Zero impact** on Property 2 or Property 3 (`is_property_owner` and `can_access_tenancy` remain active there). | User can still log in via User ID or Gmail to access other authorized properties, while Property 1 queries return 0 rows immediately. |
| **Global Account Suspension** | `private.tenant_login_aliases.status = 'suspended'` + `private.user_session_controls.min_session_created_at = NOW()` + Supabase Auth `ban_duration` + global refresh revocation | Blocks **all** access across all properties & invalidates existing Access JWTs immediately via `is_current_session_valid()`. | Both User ID Login and Gmail Login fail with generic error. |

- **Local Dexie Isolation:** On `signOut`, account switch, or detected suspension (`status = 'suspended'`), cached Dexie records for that user/property are purged immediately so stale offline data cannot be read.

---

## 3. Historical Tenant RLS Matrix (`tenancies.status = 'ended'`, `property_memberships.status = 'historical'`)

| Table / Resource | `SELECT` | `INSERT` | `UPDATE` | `DELETE` | Condition |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `properties` / `floors` / `units` | **Allow** | Deny | Deny | Deny | Only own historical `unit_id` / `property_id` + `has_completed_password_setup()` |
| `tenancies` | **Allow** | Deny | Deny | Deny | Only `tenant_user_id = auth.uid()` |
| `bill_results` / `bill_line_items` / `bill_revisions` | **Allow** | Deny | Deny | Deny | Only own `tenancy_id` AND `bill_status IN ('published','partially_paid','paid')` |
| `payments` | **Allow** | Deny | Deny | Deny | Only own `bill_result_id` |
| `storage.objects` (`dpdc-bill-pdfs`) | **Allow** | Deny | Deny | Deny | Only own `tenancy_id` + published `bill_result_id` (60s signed URL) |
| `meter_readings` (new / next tenant's) | **Deny** | Deny | Deny | Deny | Only readings belonging to own `tenancy` period (`is_published_to_tenant = TRUE`) |
| `announcements` (new active-only) | **Deny** | Deny | Deny | Deny | Active tenants only (`pm.status = 'active'`) |
| Any other Tenant / Property | **Deny** | Deny | Deny | Deny | Strict cross-tenant & cross-property isolation |
