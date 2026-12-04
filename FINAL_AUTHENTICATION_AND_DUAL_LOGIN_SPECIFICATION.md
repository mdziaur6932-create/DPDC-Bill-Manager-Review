# DPDC Bill Manager 2.0 — Final Authentication & Dual Login Specification

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.3` (Dual Auth & Deadlock-Free Security Hardening — Read-Only Architecture)

---

## 1. Canonical Identity & Authentication Model

- **Authentication Mechanism:** **Supabase Auth Email + Password** (`signInWithPassword`) for both Owner and Tenant. *(Google OAuth is NOT used or silently mixed into this design, ensuring password-based login works identically across Method A and Method B.)*
- **Single Canonical Identity:** `auth.users.id` is the sole canonical identity across Web/PWA, Android Capacitor, and Windows Tauri v2. `public.users.id` references `auth.users(id)`.
- **One Account, Two Login Aliases:**
  - **Method A (User ID + Password):** Tenant enters their Owner-created `User ID` + `Password`.
  - **Method B (Verified Gmail + Password):** Tenant enters their verified `Gmail` + `Password`.
  - Both methods authenticate the **exact same `auth.users.id`** and yield the exact same Supabase Auth session and `property_memberships` permissions. No second Auth account or custom password hash table is ever created.

---

## 2. Method A: Username Login Architecture (`tenant-username-login` Edge Function)

Because Supabase Auth `signInWithPassword` requires an email or phone (not an arbitrary username), Username Login is implemented via a dedicated **Supabase Edge Function (`tenant-username-login`)**:

1. **Client Request:** Client submits `{ username, password }` over HTTPS to `POST /functions/v1/tenant-username-login`.
2. **Input Validation & Normalization:** Edge Function trims and lowercases `username` (`normalized_username`) and validates non-empty `password` (max length bounded).
3. **Rate Limiting & Brute-Force Protection:**
   - Per-IP and per-`normalized_username` sliding-window rate limits + progressive lockout (`failed_login_attempts >= 5` → `locked_until = NOW() + INTERVAL '15 minutes'`).
4. **Private Alias Resolution (`private.tenant_login_aliases`):**
   - Edge Function (the **only** server-side component holding `SUPABASE_SERVICE_ROLE_KEY`, never bundled into React, Vite, APK, AAB, or Tauri EXE) queries `private.tenant_login_aliases` joined with `auth.users`.
5. **Pre-Auth Checks (Generic Error on Any Failure):**
   - Alias exists, `status IN ('pending_activation', 'active')` (allows first-login onboarding; strictly rejects `'suspended'` and `'archived'`), `locked_until IS NULL OR locked_until < NOW()`, and if `must_change_password = TRUE`, `temp_password_expires_at > NOW()`.
   - Canonical `auth.users.email_confirmed_at IS NOT NULL` (Gmail verified).
   - If any check fails, return HTTP `401` with generic `"Invalid login credentials"` (zero user/alias enumeration).
6. **Canonical Auth Verification:**
   - Edge Function calls `supabaseAnonClient.auth.signInWithPassword({ email: verifiedGmail, password })`.
   - On failure: increment `failed_login_attempts` (without leaking whether alias existed) and return generic `"Invalid login credentials"`.
   - On success: reset `failed_login_attempts = 0`, log `auth.username_login_success` (logging `auth_user_id` only — **never** logging passwords, tokens, or raw secrets), and return `{ session, must_change_password }` to the client.
7. **First-Login Mandatory Password Change (`v2.2` Server-Side Enforced):**
   - If `must_change_password = TRUE`, `public.has_completed_password_setup()` returns `FALSE` in PostgreSQL RLS, blocking **all** Tenant API reads/writes for both Method A and Method B (React `ForcePasswordChangeScreen` is UI only).
   - Clearing `must_change_password = FALSE` occurs server-side only after verified password update, revoking prior sessions (`scope: 'others'`) and purging pre-change local Dexie state.

---

## 3. Method B: Verified Gmail Login

1. Tenant enters their Gmail address (`email.trim().toLowerCase()`) and password.
2. Client calls `supabase.auth.signInWithPassword({ email, password })` directly.
3. Session resolver verifies `user.email_confirmed_at` (confirmed server-side via `auth.users` in RLS/RPCs, never trusting JWT email claim alone) and `public.has_completed_password_setup()`.
4. If Gmail is unverified or Tenant membership for a property is `'suspended'`/`'pending_activation'`, access to that property's Tenant resources is denied.

---

## 4. Private Login Alias Schema (`private.tenant_login_aliases`)

**Why `private` schema + explicit revocations?** PostgREST Exposed Schemas is verified to contain `public` only (never `private`), and `REVOKE ALL ON SCHEMA private` + `REVOKE ALL ON ALL TABLES IN SCHEMA private` from `PUBLIC, anon, authenticated` blocks direct SQL/API access, leaving `service_role` Edge Functions as the sole reader/writer.

| Column | Type & Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | Row ID |
| `auth_user_id` | `UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE` | 1-to-1 binding to single canonical Auth identity |
| `normalized_username` | `TEXT NOT NULL UNIQUE CHECK (normalized_username ~ '^[a-z0-9._-]{4,32}$')` | Case-insensitive unique User ID |
| `display_username` | `TEXT NOT NULL` | Display format |
| `created_by_owner_id` | `UUID NOT NULL REFERENCES public.users(id)` | Auditing creator |
| `last_property_id` | `UUID REFERENCES public.properties(id) ON DELETE SET NULL` | Context only (non-authoritative) |
| `status` | `TEXT NOT NULL DEFAULT 'pending_activation' CHECK (status IN ('pending_activation','active','suspended','archived'))` | Alias lifecycle |
| `must_change_password` | `BOOLEAN NOT NULL DEFAULT TRUE` | Enforces first-login password change |
| `temp_password_expires_at` | `TIMESTAMPTZ` | Expiry for initial temporary password |
| `failed_login_attempts` | `INTEGER NOT NULL DEFAULT 0` | Brute-force lockout counter |
| `locked_until` | `TIMESTAMPTZ` | Lockout timestamp |
| `created_at`, `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Audit timestamps |

- **No password column** exists anywhere in `private.tenant_login_aliases` or `public.*`.
- **Tenants cannot arbitrarily change `normalized_username`** to hijack another user's alias (no client `UPDATE` grant on `private.tenant_login_aliases`).
- **Move-out / Multi-property behavior:** Ending a tenancy does **not** delete the alias; the Tenant retains their single `auth_user_id` and alias for historical bill access or future tenancies, while `property_memberships` + `tenancies` govern per-property access.
