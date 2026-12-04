# DPDC Bill Manager 2.0 — Final Tenant Account Provisioning & Password Lifecycle

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.3` (Deadlock-Free Read-Only Architecture Specification)

---

## 1. End-to-End Owner-Created Tenant Provisioning & Activation Workflow

1. **Owner Selects Target:** Owner selects `Property`, `Floor`, `Unit`, and enters Tenant `Full Name`, mandatory `Gmail Address` (`*@gmail.com` or valid Gmail domain validated), and desired `User ID`.
2. **Privacy-Safe Uniqueness Check:** Owner calls `SECURITY DEFINER` RPC `public.check_username_available(p_username TEXT)` → returns only `{ available: boolean }` (never discloses who owns a taken alias or any email).
3. **Server-Side Provisioning (`provision-tenant-account` Edge Function):**
   - Verifies caller is `is_property_owner(property_id)` and target `unit_id` has no conflicting active tenancy.
   - Generates a **cryptographically random temporary password** (14+ chars, mixed classes) and creates/links the canonical `auth.users` account (if new, `email_confirm: false` until verified).
   - Atomically inserts `private.user_session_controls` (`auth_user_id`, `min_session_created_at = '1970-01-01T00:00:00Z'`, `ON CONFLICT DO NOTHING`) and `private.tenant_login_aliases` (`status = 'pending_activation'`, `must_change_password = TRUE`, `temp_password_expires_at = NOW() + INTERVAL '72 hours'`). If control-row initialization fails, the entire transaction rolls back.
   - Inserts `tenancies` (`status = 'pending'`) and `tenant_invitations` (`SHA-256(raw_token)`, `status = 'pending'`, 7-day expiry).
   - **Cross-Service Atomicity & Retry (`v2.8` / `v2.9`):** Auth Admin `createUser` and PostgreSQL provisioning are separate service calls; if DB provisioning fails, the Edge Function executes compensating `auth.admin.deleteUser()` (or logs `provisioning.orphaned_auth_user`; orphans have zero access via `property_memberships`/`tenancies`/`owner_memberships` RLS per `FINAL_V29_ORPHAN_AUTH_USER_SECURITY_CORRECTION.md`). On lost-response retry, `provision-tenant-account` rotates to a new temporary password (`updateUserById` + `FOR UPDATE`) for `pending_activation` accounts per `FINAL_V29_TEMPORARY_CREDENTIAL_RETRY_AND_RECOVERY.md`.
   - **Important:** Tenant membership is **NOT** activated on creation; it remains `'pending'` until Gmail verification + invitation acceptance complete.
4. **One-Time Credential Delivery:** The temporary password is displayed **once** to the Owner (with a copy button, never stored in DB or `audit_logs`) to share securely with the Tenant alongside the verification/invitation link.
5. **Gmail Verification, Login & Scoped Invitation Acceptance (`v2.3` Deadlock-Free):**
   - Tenant clicks the Gmail verification link (confirming `auth.users.email_confirmed_at IS NOT NULL`).
   - Tenant logs in via **Method A** (`User ID + Temporary Password` — `tenant-username-login` permits `pending_activation`) or **Method B** (`Verified Gmail + Temporary Password`), then accepts the invitation via `public.accept_tenant_invitation(p_raw_token)`.
   - The atomic RPC verifies `email_confirmed_at IS NOT NULL` + email match in `auth.users`, activates `tenancies` (`status = 'active'`), `property_memberships` (`role = 'tenant'`, `status = 'active'`), and `private.tenant_login_aliases` (`status = 'active'`), while keeping `must_change_password = TRUE` so all Tenant data remains RLS-blocked.
6. **Mandatory First-Login Password Change *(v2.5 Atomic Session Cutoff)*:**
   - Because `must_change_password = TRUE`, `public.has_completed_password_setup()` still blocks all Tenant data until the Tenant submits `{ current_temporary_password, new_password }` to `complete-first-login-password-change` Edge Function.
   - Per `FINAL_V25_PASSWORD_CHANGE_WORKFLOW_CORRECTION.md`, the Edge Function server-verifies `current_temporary_password` via `signInWithPassword`, updates `auth.users` via `updateUserById`, issues `new_session`, atomically sets `private.user_session_controls.min_session_created_at = new_session.created_at` + `must_change_password = FALSE`, and revokes prior sessions (`scope: 'others'`). Pre-change Access JWTs are immediately blocked by `public.is_current_session_valid()`.
   - **Owner Blindness:** Once changed, the Owner can **never** read, retrieve, or view the Tenant's permanent password.

---

## 2. Password, Recovery & Account Lifecycle Operations

| Lifecycle Event | Mechanism & Security Rule |
| :--- | :--- |
| **Permanent Password Update (`v2.7`)** | User updates password via server-verified endpoint/Edge Function → updates `auth.users`, atomically sets `private.user_session_controls.min_session_created_at = new_session.created_at`, revokes prior sessions (`scope: 'others'`), and invalidates all old Access JWTs immediately. |
| **Password Reset (Forgot Password)** | Uses Supabase Auth `resetPasswordForEmail(verifiedGmail)` — sent **only** to the verified Gmail address (never to an unverified email or shown to the Owner). |
| **Lost User ID Recovery** | Tenant signs in via **Method B (Verified Gmail + Password)** and views their own `display_username` in Profile/Settings, or uses a generic `"Send User ID reminder to verified Gmail"` endpoint (always returns generic `"If an account matches, an email has been sent"`). |
| **Gmail Change & Reverification** | Tenant initiates email change via `supabase.auth.updateUser({ email: newGmail })`. Until the new Gmail is confirmed (`email_confirmed_at` updated / `new_email` cleared), elevated/invitation actions are blocked and `accept_tenant_invitation` rejects unverified email changes. |
| **Account Suspension & Reactivation (`v2.7`)** | **Property-Scoped Suspension:** Owner sets `property_memberships.status = 'suspended'` for that specific property only — leaving `private.user_session_controls`, `private.tenant_login_aliases`, and any other properties (Owner/Manager/Tenant) completely unaffected. **Global Account Suspension:** Separate explicit admin action atomically setting `private.tenant_login_aliases.status = 'suspended'`, `private.user_session_controls.min_session_created_at = NOW()`, Auth ban, and global refresh-token revocation. |
| **Session Revocation** | Password change, suspension, move-out, or explicit `Sign Out Everywhere` triggers session revocation (client `signOut({ scope: 'global' })` when user-initiated, or `SECURITY DEFINER` RPC setting `rotation_pending = TRUE` pre-Auth, then `min_session_created_at = pg_catalog.now()` + `DELETE FROM auth.sessions` fenced by `active_rotation_generation` per `FINAL_V31_CREDENTIAL_ROTATION_FAIL_CLOSED_CORRECTION.md`) and purges local Dexie caches for that user. |
