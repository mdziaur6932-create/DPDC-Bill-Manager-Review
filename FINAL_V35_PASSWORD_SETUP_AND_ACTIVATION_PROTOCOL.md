# DPDC Bill Manager 2.0 — v3.5 Password Setup & Activation Protocol

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.5` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Hardened Server-Side Activation Requirements

A client-side password-change screen is **never** an authorization boundary. Tenant activation (`complete-tenant-password-setup`) must enforce **all** of the following server-side inside PostgreSQL + Edge Function:

1. **One-Time, Server-Generated Activation Token:** Generated on the server when issuing/rotating credentials; stored only as `SHA-256(activation_token)` in `private.tenant_login_aliases.activation_token_hash` (with `activation_token_expires_at`).
2. **Generation Binding:** Bound to `(auth_user_id, active_rotation_generation)`. Any credential rotation or identity replacement invalidates prior activation tokens immediately.
3. **Atomic Single-Use Consumption:** Consumed inside a single PostgreSQL transaction (`UPDATE ... WHERE auth_user_id = ... AND activation_token_hash = ... AND activation_token_used_at IS NULL AND must_change_password = TRUE AND rotation_pending = FALSE RETURNING *`), preventing replay and concurrent activation races.
4. **Invitation Expiry & Revocation:** `public.tenant_invitations` remains checked (`status = 'pending'`, `expires_at > pg_catalog.now()`) and revoked on rotation/cancellation.
5. **Verified Gmail Ownership Check:** `auth.users.email_confirmed_at IS NOT NULL` is verified server-side before activation or invitation acceptance can complete.
6. **Server-Side Activation State:** `must_change_password = FALSE` and `status = 'active'` live in `private.tenant_login_aliases`, completely independent of client UI state.

---

## 2. Honest Scope: Defense-in-Depth vs Delayed GoTrue Overwrite

- **What this protocol solves:** Blocks replay of stale invitations/activation tokens, blocks unverified Gmail activation, blocks concurrent activation races, and ensures `pw_A` knowledge alone cannot complete activation without the current generation's activation token.
- **What this protocol does NOT solve alone:** It does **not** prevent a delayed GoTrue `updateUserById(pw_A)` request from overwriting the password *after* activation if the same `auth.users.id` was reused. That post-activation vector is eliminated only by **Tenant Identity Replacement (`FINAL_V35_TENANT_IDENTITY_REPLACEMENT_ARCHITECTURE.md`)**.
