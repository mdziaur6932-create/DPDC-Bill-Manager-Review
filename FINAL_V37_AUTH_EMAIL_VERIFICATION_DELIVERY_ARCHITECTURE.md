# DPDC Bill Manager 2.0 — v3.7 Auth Email Verification Delivery Architecture

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.7` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Critical Defect in v3.6

v3.6 called `auth.admin.createUser({ email: tenantGmail, password: tempPassword_New, email_confirm: false })` and assumed a Gmail verification email would be dispatched.

**Verified Official Supabase Documentation:**
- `auth.admin.createUser()` with `email_confirm: false` creates the user with `email_confirmed_at IS NULL` and **does NOT send any confirmation email**.
- `auth.admin.generateLink()` generates `action_link` / `hashed_token` / `email_otp` programmatically and **does NOT send any email**.
- `auth.admin.inviteUserByEmail()` is designed to create a *new* user and send Supabase's invite template (which logs the user in via an invite token). **Compatibility with an already-created unconfirmed user with a temporary password is NOT guaranteed** and `inviteUserByEmail()` **must NOT be used** here (risking duplicate-user errors or bypassing the temporary-password activation protocol).

---

## 2. Hardened v3.7 Verification Delivery Workflow (Zero Duplicate Identities)

1. **Create Exactly One Replacement Identity:**
   - Edge Function (`service_role` only, never exposed to client) calls:
     `auth.admin.createUser({ email: tenantGmail, password: tempPassword_New, email_confirm: false, app_metadata: { dpdc_saga_id: sagaId, dpdc_saga_gen: generation } })`
   - `email_confirmed_at` remains `NULL` until the Tenant actually completes Gmail verification.
   - Correlation IDs live in **`app_metadata`** (server/admin-only, never user-editable like `user_metadata`).
2. **Atomic DB Rebind & Token Binding:**
   - Single PostgreSQL TX rebinds `tenancies`, `property_memberships`, `tenant_login_aliases`, inserts `tenant_invitations` (`SHA-256(inviteToken)`), and binds `activation_token_hash = SHA-256(activationToken)` to `(new_auth_user_id, saga_id, generation)` with `expires_at` and single-use `activation_token_used_at IS NULL`.
3. **Genuine Verification Email Dispatch (Two Supported Server Paths):**
   - **Option 1 (Supabase Custom SMTP + `auth.resend`):** Call `supabase.auth.resend({ type: 'signup', email: tenantGmail })` from the Edge Function (requires Custom SMTP configured in Supabase Auth; built-in SMTP is dev-only and drops non-team emails).
   - **Option 2 (Custom Mailer + `generateLink`):** Call `auth.admin.generateLink({ type: 'signup', email: tenantGmail, password: tempPassword_New })` and send `action_link` / `email_otp` via Resend/Postmark.
   - **Phase B1 Live Verification Gate:** Before Phase B1 implementation, verify on the target Supabase project whether `auth.resend({ type: 'signup' })` and/or `generateLink({ type: 'signup' })` works cleanly on a user created via `auth.admin.createUser({ email_confirm: false })` without creating a second identity.
4. **Server-Side Verification & Anti-Replay Enforcement:**
   - Client-provided `email_verified` metadata is **never** trusted.
   - `accept_tenant_invitation()` and `complete-tenant-password-setup` enforce server-side: `auth.users.email_confirmed_at IS NOT NULL`, valid `tenant_invitations` hash/expiry, and atomic single-use consumption of `activation_token_hash` bound to `(new_auth_user_id, saga_id, generation)`.
5. **Email Delivery Failure & Safe Retry (`v3.8` Aligned):**
   - After `database_rebind_completed`, Saga enters canonical state `email_dispatch_pending` (`FINAL_V38_CANONICAL_SAGA_STATE_MACHINE.md`). If dispatch fails, Saga enters `recovery_required` with `resume_state = 'email_dispatch_pending'`. Retry **only** re-dispatches verification email (`FINAL_V38_AUTH_VERIFICATION_PROVIDER_DECISION.md`) and **never** calls `createUser()` again.
