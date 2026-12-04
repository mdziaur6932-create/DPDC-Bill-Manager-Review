# DPDC Bill Manager 2.0 — v2.3 Authentication Workflow Correction (Deadlock Resolution)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.3` (Documentation-Only Correction — Phase B1 NOT Started)

---

## 1. Original Issue & Root Cause

In `v2.2`, two rules collided to create an onboarding deadlock for newly provisioned Tenants:
1. `private.tenant_login_aliases` started with `status = 'pending_activation'` and `must_change_password = TRUE`, while `tenant-username-login` required `status = 'active'` (blocking Method A login before invitation acceptance).
2. `public.has_completed_password_setup()` returned `FALSE` while `must_change_password = TRUE`, and `FINAL_V22_TENANT_ACCESS_AND_SESSION_ENFORCEMENT.md` stated that this blocked **both** Tenant RLS data queries **and** `public.accept_tenant_invitation()`.
3. As a result, a Tenant could neither log in via Method A nor accept the invitation before changing their password, while password-change completion required an authenticated session tied to the activated onboarding flow.

---

## 2. Corrected Deadlock-Free Workflow (Zero Security Weakening)

```text
1. Provisioning (Owner -> provision-tenant-account Edge Function)
   ├── Creates/links canonical auth.users (same ID for both login methods)
   ├── Sets private.tenant_login_aliases: status = 'pending_activation', must_change_password = TRUE, temp_password_expires_at = NOW() + 72h
   ├── Sets tenancies: status = 'pending'
   └── Sets tenant_invitations: SHA-256(raw_token), status = 'pending', 7-day expiry

2. Gmail Verification
   └── Tenant confirms Gmail -> auth.users.email_confirmed_at IS NOT NULL

3. Initial Login (Method A OR Method B -> same auth.users.id)
   ├── Method A (User ID + Temp Password): tenant-username-login Edge Function permits alias.status IN ('pending_activation', 'active')
   │   (strictly rejects 'suspended' / 'archived', checks email_confirmed_at IS NOT NULL & temp_password_expires_at > NOW())
   └── Method B (Verified Gmail + Temp Password): signInWithPassword({ email, password })

4. Scoped Onboarding Step 1: accept_tenant_invitation(p_raw_token)
   ├── Narrowly scoped RPC: does NOT require has_completed_password_setup() = TRUE
   ├── Verifies auth.users.email_confirmed_at IS NOT NULL + LOWER(auth.users.email) = LOWER(invited_email)
   ├── Verifies SHA-256(raw_token) (FOR UPDATE), status = 'pending', expires_at > NOW(), unit/property/tenancy match
   ├── Activates tenancies ('active'), property_memberships ('tenant', 'active'), alias ('active')
   └── IMPORTANT: must_change_password REMAINS TRUE -> ALL Tenant RLS data queries stay 100% BLOCKED!

5. Scoped Onboarding Step 2: complete-first-login-password-change Edge Function
   ├── Verifies Bearer JWT (auth.uid()) and rejects new_password == current_temporary_password
   ├── Server-side verifies current_temporary_password via signInWithPassword({ email, password: current_temporary_password })
   ├── Updates password via supabaseAdmin.auth.admin.updateUserById(auth.uid(), { password: new_password })
   ├── ONLY AFTER updateUserById succeeds: sets must_change_password = FALSE, temp_password_expires_at = NULL
   ├── Revokes all prior sessions (global/others rotation) & returns fresh session
   └── Client purges pre-change local Dexie cache -> has_completed_password_setup() now returns TRUE
```

---

## 3. Exact Responsibility Matrix (First-Login Password Change)

| Component | Exact Responsibility |
| :--- | :--- |
| **Supabase Auth (`updateUserById`)** | Authoritative password store & hash update; never accepts a client-supplied "success" flag. |
| **`complete-first-login-password-change` Edge Function** | Re-verifies `current_temporary_password` server-side via `signInWithPassword`, calls `updateUserById`, clears `must_change_password = FALSE` only on Auth success, rotates sessions, and logs `auth.first_login_password_changed` (never logs passwords/tokens). |
| **`private.tenant_login_aliases.must_change_password`** | Server-side state flag (`TRUE` until verified password change succeeds); unreadable/unwritable by `anon` or `authenticated`. |
| **`public.has_completed_password_setup()`** | `SECURITY DEFINER` (`SET search_path = ''`) gate in every Tenant RLS `SELECT` policy and `dpdc-bill-pdfs` Storage policy; returns `FALSE` while `must_change_password = TRUE`. |
| **Session Revocation & Dexie Purge** | Revokes pre-change sessions so stolen temporary sessions cannot persist; purges local IndexedDB caches on sign-out, account switch, or password completion. |

---

## 4. Documents Changed & Implementation Tests Required
- **Documents Updated:** `FINAL_AUTHENTICATION_AND_DUAL_LOGIN_SPECIFICATION.md`, `FINAL_TENANT_ACCOUNT_PROVISIONING_AND_RECOVERY.md`, `FINAL_PAYMENT_AND_INVITATION_SECURITY.md`, `FINAL_SECURITY_AND_RLS_SPECIFICATION.md`, `FINAL_V22_TENANT_ACCESS_AND_SESSION_ENFORCEMENT.md`, `FINAL_V22_SECURITY_CORRECTIONS_REPORT.md`, `FINAL_PHASE_A_REVIEW_REPORT.md`, `FINAL_SECURITY_GAP_AND_RESOLUTION_REPORT.md`, `FINAL_PHASE_B_APPROVAL_CHECKLIST.md`.
- **Required Implementation Tests:** `T01`–`T26` plus `T27` (Pending-activation Tenant logs in via Method A, accepts invitation while `must_change_password = TRUE`, confirms `bill_results` still returns 0 rows via REST, completes `complete-first-login-password-change`, then reads own published bills).
