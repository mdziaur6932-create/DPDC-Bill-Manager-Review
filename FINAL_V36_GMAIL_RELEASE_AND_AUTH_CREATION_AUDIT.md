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
   - Call `auth.admin.createUser({ email: tenantGmail, password: tempPassword_New, email_confirm: false, app_metadata: { dpdc_saga_id: sagaId, dpdc_saga_gen: generation } })` -> creates `new_auth_user_id`.
   - **Critical Rule (`v3.7` Hardened):** `createUser()` does **not** send any confirmation email (`FINAL_V37_AUTH_EMAIL_VERIFICATION_DELIVERY_ARCHITECTURE.md`), and `email_confirm: false` means **Gmail is NOT yet verified** (`email_confirmed_at IS NULL`).
   - **Timeout / Uncertain Outcome:** Saga enters `recovery_required` and uses deterministic correlation lookup (`FINAL_V37_AUTH_USER_DISCOVERY_AND_IDEMPOTENCY.md`) before ever retrying `createUser()`.
4. **Step 4 — Atomic DB Rebind + Invitation + Activation Token:**
   - Single PostgreSQL TX rebinds `property_memberships`, `tenancies`, `tenant_login_aliases` (`must_change_password = TRUE`, `activation_token_hash = SHA-256(token)` bound to `(new_auth_user_id, saga_id, generation)`), cancels prior pending `tenant_invitations`, and inserts the new `tenant_invitations` row (`SHA-256(inviteToken)`).
5. **Step 5 — Genuine Verification Email Dispatch & Activation:**
   - Verification email is dispatched explicitly via `supabase.auth.resend({ type: 'signup', email: tenantGmail })` (Custom SMTP) or `auth.admin.generateLink({ type: 'signup', ... })` + custom mailer (`inviteUserByEmail()` is **not** used). `accept_tenant_invitation()` and `complete-tenant-password-setup` verify `auth.users.email_confirmed_at IS NOT NULL` server-side.
