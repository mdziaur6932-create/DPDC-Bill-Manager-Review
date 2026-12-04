# DPDC Bill Manager 2.0 — v3.8 Auth Verification Provider Decision

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.8` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Compatibility Comparison (Documented vs SDK vs Live Verification Gate)

| Option | Officially Documented Behavior | SDK-Level Behavior (`@supabase/supabase-js`) | Requires Live Phase B1 Verification |
| :--- | :--- | :--- | :--- |
| **1. `auth.admin.createUser({ email_confirm: false })`** | Creates `auth.users` row with `email_confirmed_at IS NULL`; **does NOT send any confirmation email**. | Returns `{ data: { user }, error }`; supports `app_metadata` (server-only). | Confirm `email_confirmed_at IS NULL` and `app_metadata` persistence under project triggers. |
| **2. `auth.resend({ type: 'signup', email })`** | Resends signup confirmation email/OTP for an unconfirmed signup; requires **Custom SMTP** in production (built-in SMTP drops non-team emails). | Accepts `{ type: 'signup', email, options: { emailRedirectTo } }`. | **YES:** Verify `auth.resend({ type: 'signup' })` sends cleanly for a user created via `auth.admin.createUser({ email_confirm: false })` (vs `signUp()`). |
| **3. `auth.admin.generateLink({ type: 'signup', email, password })`** | Generates `action_link` / `hashed_token` / `email_otp` **without sending any email**; skips creating a duplicate user if email already exists. | Returns `{ data: { properties: { action_link, hashed_token, email_otp }, user }, error }`. | **YES:** Verify calling `generateLink({ type: 'signup' })` on an already-created user does not fail or unexpectedly alter password/state. |
| **4. Custom Transactional Mailer (Resend/Postmark + `generateLink`)** | Full delivery control, bounce/error telemetry, zero built-in SMTP limits. | Edge Function sends `action_link` via provider HTTPS API using server secret. | **YES:** Verify `action_link` `redirect_to` against Supabase URL allowlist. |

---

## 2. Final Recommended Verification Workflow

1. **Identity Creation:** Create **one** replacement identity via `auth.admin.createUser({ email: tenantGmail, password: tempPassword_New, email_confirm: false, app_metadata: { dpdc_saga_id: sagaId, dpdc_saga_gen: generation } })`. Never call `inviteUserByEmail()`.
2. **DB Rebind:** Execute single-TX DB rebind (`database_rebind_completed`), then transition Saga to **`email_dispatch_pending`** (with `last_completed_step = 'database_rebind_completed'`, `resume_state = 'email_dispatch_pending'`).
3. **Verification Email Dispatch:**
   - **Primary (if Phase B1 live check passes):** `auth.admin.generateLink({ type: 'signup', email: tenantGmail, password: tempPassword_New, options: { redirectTo: allowlistedAppUrl } })` -> send `action_link` via server-side transactional mailer (or `auth.resend({ type: 'signup' })` with Custom SMTP).
   - **Retries:** Any dispatch failure keeps Saga in `email_dispatch_pending` / `recovery_required` (`resume_state = 'email_dispatch_pending'`); retries **only** re-dispatch email and **never** call `createUser()`.
4. **Confirmation, Replay & Binding Enforcement:**
   - Redirect URL must match Supabase Dashboard allowlist (`redirect_to`).
   - Verification link & `activation_token_hash` expire (`72h` / `7d` invite) and are single-use (`activation_token_used_at IS NULL` CAS).
   - `accept_tenant_invitation()` and `complete-tenant-password-setup` enforce `auth.users.email_confirmed_at IS NOT NULL` + `(new_auth_user_id, saga_id, generation)` match server-side.
