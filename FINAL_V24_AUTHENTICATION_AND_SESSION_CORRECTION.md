# DPDC Bill Manager 2.0 — v2.4 Authentication & Session Lifecycle Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.4` (Documentation-Only Correction — Phase B1 NOT Started)

---

## 1. Authentication vs Authorization Separation (Method A & Method B)

Authentication (proving identity) is strictly separated from Authorization (accessing business data):
1. **Verified Gmail Mandatory:** Both Method A (`User ID + Password`) and Method B (`Verified Gmail + Password`) require `auth.users.email_confirmed_at IS NOT NULL`.
2. **Same Canonical Identity (`auth.users.id`):** Method A resolves `private.tenant_login_aliases` → `auth.users.email` inside `tenant-username-login` and calls `signInWithPassword`; Method B calls `signInWithPassword` directly against the exact same `auth.users.id`.
3. **Onboarding Authentication (`pending_activation`):** A Tenant with `status = 'pending_activation'` can **authenticate** via either Method A or Method B solely to reach onboarding (`accept_tenant_invitation` + `complete-first-login-password-change`).
4. **Strict Business-Data Block (`must_change_password = TRUE`):** `public.has_completed_password_setup()` returns `FALSE` in PostgreSQL RLS while `must_change_password = TRUE`, blocking **all** Tenant reads/writes (`bill_results`, `meter_readings`, `payments`, `announcements`, `units`, `dpdc-bill-pdfs`).
5. **Unlock Only After Verified Password Setup:** Only after `complete-first-login-password-change` succeeds server-side does `has_completed_password_setup()` return `TRUE`.

---

## 2. First-Login Password Change & Session Lifecycle *(Superseded by v2.5)*

> **v2.5 Supersession Notice:** Steps 5–7 below from v2.4 are **superseded** by [FINAL_V25_PASSWORD_CHANGE_WORKFLOW_CORRECTION.md](FINAL_V25_PASSWORD_CHANGE_WORKFLOW_CORRECTION.md) and [FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md](FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md). In v2.5, `new_session` is issued *before* atomically setting `private.user_session_controls.min_session_created_at = new_session.created_at` and `must_change_password = FALSE`, and RLS enforces `public.is_current_session_valid()` so pre-change Access JWTs cannot pass RLS even before `exp`.

Per Supabase Auth documentation (`auth.admin.updateUserById` and `auth.signOut` scopes):
- **`auth.admin.updateUserById(uid, { password })` returns `{ data: { user }, error }` — it does NOT return a new Auth session.**
- **Exact Server-Side Sequence (`complete-first-login-password-change` Edge Function):**
  1. Validate caller Bearer JWT (`auth.getUser(jwt)` → `auth.uid()`).
  2. Reject if `new_password === current_temporary_password` or fails strength rules.
  3. **Verify Temporary Password Server-Side:** Call `anonClient.auth.signInWithPassword({ email: verifiedGmail, password: current_temporary_password })` (never trust a client Boolean).
  4. **Update Password:** Call `adminClient.auth.admin.updateUserById(auth.uid(), { password: new_password })`.
  5. **Clear Flag Only After Auth Success:** Only if step 4 returns `error === null`, update `private.tenant_login_aliases` setting `must_change_password = FALSE`, `temp_password_expires_at = NULL`.
  6. **Issue Fresh Post-Change Session:** Call `anonClient.auth.signInWithPassword({ email: verifiedGmail, password: new_password })` to obtain a fresh `{ access_token, refresh_token, user }` session.
  7. **Revoke Prior Sessions (`scope: 'others'`):** Using a user-scoped client with the new session, call `auth.signOut({ scope: 'others' })` to terminate all other/prior refresh tokens while keeping the newly issued session. *(Note: per Supabase docs, already-minted JWTs remain valid until natural short expiry, though refresh tokens are immediately revoked.)*
  8. **Client Dexie Purge:** Client purges pre-change local Dexie state **before** persisting the new session and querying Tenant data.

---

## 3. Explicit Session Revocation Policies & Failure Recovery

| Scenario | Sign-Out Scope | Effect & Recovery |
| :--- | :--- | :--- |
| **First-Login Password Change** | `scope: 'others'` (after fresh `signInWithPassword`) | Terminates all prior temporary sessions while returning the fresh session to the active device. **If `signOut` or network fails after step 4–5:** Tenant is NOT locked out — they log in normally with their new password via Method A or Method B (or `resetPasswordForEmail`). |
| **Ordinary User Sign-Out** | `scope: 'local'` (or `'global'` on "Sign Out Everywhere") | Clears current device session and purges local Dexie records for that user. |
| **Global Account Suspension** | `scope: 'global'` + `ban_duration` | Terminates all sessions across all devices and blocks both login methods. |
| **Client `SIGNED_OUT` / Expired Token** | Local state reset | Client listener (`onAuthStateChange`) clears in-memory auth/role state, purges sensitive cached Tenant Dexie tables, and routes to Login without exposing prior user's cache. |
