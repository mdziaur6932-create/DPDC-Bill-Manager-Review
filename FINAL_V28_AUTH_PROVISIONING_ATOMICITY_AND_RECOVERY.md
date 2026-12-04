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
| **Compensating `deleteUser()` also fails (Orphaned Auth user) *(v2.9 Corrected)*** | Edge Function logs `provisioning.orphaned_auth_user` (`auth_user_id`, zero secrets). Note: `on_auth_user_created` **did** create `public.users` + `user_session_controls`, **NOT** `property_memberships`/`tenancies`/`owner_memberships` — so every Owner, Tenant, Manager, PIM, and Storage RLS policy denies the orphan (see `FINAL_V29_ORPHAN_AUTH_USER_SECURITY_CORRECTION.md`). |
| **`on_auth_user_created` trigger fails** | Auth `createUser` fails atomically at the Auth DB level; nothing is left orphaned. |
| **DB records created, HTTP response lost *(v2.9/v3.0 Corrected)*** | Plaintext temp passwords are never stored. Retrying executes the v3.0 Saga (`FINAL_V30_CREDENTIAL_ROTATION_SAGA_AND_RECOVERY.md`): rotates to a new temp password (`updateUserById` + `FOR UPDATE` + `credential_rotation_attempts` + old token cancellation + server-side `DELETE FROM auth.sessions` & `min_session_created_at` bump) for `pending_activation`, or reissues only the invitation for active multi-property users. |
| **Concurrent Owner provisioning requests** | DB unique index on `normalized_username` + advisory/unit row lock allows 1 success, 1 clean conflict error. |
| **Existing Auth user linked to another property** | Reuses canonical `auth_user_id`; preserves existing `user_session_controls` and other-property `property_memberships`; adds only new property's `tenancies` (`'pending'`) + `tenant_invitations`. |
