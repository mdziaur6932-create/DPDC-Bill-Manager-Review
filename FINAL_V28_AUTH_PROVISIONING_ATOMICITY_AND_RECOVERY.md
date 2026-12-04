# DPDC Bill Manager 2.0 — v2.8 Auth Provisioning Atomicity & Recovery

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.8` (Documentation-Only Specification)

---

## 1. Cross-Service Boundary (Auth API vs PostgreSQL Transaction)

**Critical Reality:** Supabase Auth Admin API (`auth.admin.createUser`) and a subsequent PostgreSQL RPC transaction are **two separate network calls**, NOT one distributed atomic transaction. A PostgreSQL `ROLLBACK` does **not** automatically delete an `auth.users` row created via the Auth Admin API.

---

## 2. Idempotent Provisioning & Compensating Recovery Sequence (`provision-tenant-account`)

1. **Pre-Flight DB Validation (Before Auth API Call):**
   - Verify caller `is_property_owner(property_id)`, target `unit_id` belongs to `property_id`, no active tenancy conflict exists, and `normalized_username` is available.
2. **Idempotency & Auth Account Create/Link:**
   - Check if `auth.users` already exists for `invited_email`:
     - **If existing Auth user (e.g., already Owner or Tenant on Property 2):** Link that canonical `auth_user_id` (do **not** overwrite their existing permanent password or create a second Auth user; only attach a new `tenancies` + `tenant_invitations` for Property 1, and create `private.tenant_login_aliases` only if they do not already have one).
     - **If new user:** Call `auth.admin.createUser({ email, password: tempPassword, email_confirm: false })` → fires `on_auth_user_created` trigger which inserts `public.users` + `private.user_session_controls(auth_user_id, '1970-01-01T00:00:00Z') ON CONFLICT DO NOTHING`.
3. **Single Atomic PostgreSQL Provisioning RPC (`private.provision_tenant_records(...)`):**
   - Acquires lock on `unit_id`; verifies/initializes `private.user_session_controls` (if missing due to trigger failure, inserts inside the same transaction or aborts); inserts/validates `private.tenant_login_aliases` (`status = 'pending_activation'`, `must_change_password = TRUE`), `tenancies` (`status = 'pending'`), and `tenant_invitations` (`status = 'pending'`).
   - Account **cannot** become `'active'` until all required security-control rows exist and invitation acceptance succeeds.

---

## 3. Failure & Recovery Matrix

| Failure Scenario | System State & Safe Compensating Action |
| :--- | :--- |
| **Auth user created, DB provisioning RPC fails** | Edge Function immediately runs compensating cleanup: `auth.admin.deleteUser(newAuthUserId)` (only if newly created in step 2) and logs `provisioning.compensated`. |
| **Compensating `deleteUser()` also fails (Orphaned Auth user)** | Edge Function logs `provisioning.orphaned_auth_user` (with `auth_user_id`, zero secrets). Because no `property_memberships`, `tenancies`, or `user_session_controls` row exists, the orphaned user has **zero RLS access** (`is_current_session_valid()` returns `FALSE`). Retrying provisioning links/resumes cleanly or admin cleans up. |
| **`on_auth_user_created` trigger fails** | Auth `createUser` fails atomically at the Auth DB level; nothing is left orphaned. |
| **DB records created, HTTP response lost** | Owner retries provisioning with same `(property_id, unit_id, invited_email, username)` → idempotent check detects existing `'pending'` tenancy/invitation for same unit and reissues invitation/temp credential safely without creating duplicates. |
| **Concurrent Owner provisioning requests** | DB unique index on `normalized_username` + advisory/unit row lock allows 1 success, 1 clean conflict error. |
| **Existing Auth user linked to another property** | Reuses canonical `auth_user_id`; preserves existing `user_session_controls` and other-property `property_memberships`; adds only new property's `tenancies` (`'pending'`) + `tenant_invitations`. |
