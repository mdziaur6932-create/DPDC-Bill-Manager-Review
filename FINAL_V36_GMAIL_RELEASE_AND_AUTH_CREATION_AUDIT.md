# DPDC Bill Manager 2.0 — v3.6 Gmail Release & New Identity Creation Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.6` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Exact Sequence & Intermediate Failure Handling

1. **Step 1 — Old Identity Lock (DB):** Commit `is_permanently_revoked = TRUE`, `rotation_pending = TRUE`, `min_session_created_at = 'infinity'`, `DELETE FROM auth.sessions WHERE user_id = old_auth_user_id`.
2. **Step 2 — Old Auth Email Change + Ban:**
   - Call `auth.admin.updateUserById(old_auth_user_id, { email: 'revoked+' + old_auth_user_id + '@invalid.local', email_confirm: true, ban_duration: '876000h' })`.
   - **Failure / Timeout:** Saga enters `recovery_required`; `old` remains permanently revoked in DB; retry inspects `getUserById(old_auth_user_id)` before proceeding.
   - **Verification Gate:** Must be verified in approved Phase B1 on the target Supabase project that renaming `old_auth_user_id`'s email frees `tenantGmail` immediately for `createUser()` without unique-email collision.
3. **Step 3 — New Auth Identity Creation (`email_confirm: false`):**
   - Call `auth.admin.createUser({ email: tenantGmail, password: tempPassword_New, email_confirm: false })` -> creates `new_auth_user_id`.
   - **Critical Rule:** `email_confirm: false` explicitly means **Gmail is NOT yet verified** (`auth.users.email_confirmed_at IS NULL`). It does **not** grant verified Gmail status.
   - **Timeout / Uncertain Outcome:** Saga enters `recovery_required` and never calls `createUser()` a second time without first checking whether `tenantGmail` already exists in `auth.users` (`listUsers` / `getUserById`).
4. **Step 4 — Atomic DB Rebind + Invitation + Activation Token:**
   - Single PostgreSQL TX rebinds `property_memberships`, `tenancies`, `tenant_login_aliases` (`must_change_password = TRUE`, `activation_token_hash = SHA-256(token)` bound to generation), cancels prior pending `tenant_invitations`, and inserts the new `tenant_invitations` row (`SHA-256(inviteToken)`).
5. **Step 5 — Gmail Verification & Activation:**
   - Verification email is sent to `tenantGmail`. `accept_tenant_invitation()` and `complete-tenant-password-setup` both verify `auth.users.email_confirmed_at IS NOT NULL` server-side before allowing activation.
