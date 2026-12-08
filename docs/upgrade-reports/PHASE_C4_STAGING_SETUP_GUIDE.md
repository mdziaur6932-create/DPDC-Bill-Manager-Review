# DPDC Bill Manager — Phase C4 Staging Environment Setup Guide

**Project Root:** `D:\All APK\DPDC`  
**Target Staging Project:** `dpdc-bill-manager-staging` (`bvaoveeugtogbdwoblfm` | `https://bvaoveeugtogbdwoblfm.supabase.co`)  
**Date:** 2026-12-08  
**Status:** SETUP GUIDE READY — Awaiting Manual Owner Staging Secrets & Test Account Provisioning

---

## A. Existing Configuration Inspection (Verified Read-Only)

- **Linked Project Ref (`supabase/.temp/project-ref`):** `bvaoveeugtogbdwoblfm`
- **Supabase Config (`supabase/config.toml`):** `project_id = "dpdc-bill-manager-staging"`, `site_url = "http://localhost:5173"`, `additional_redirect_urls = ["http://127.0.0.1:4173"]`.
- **`.env.example`:** Defines `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (client-safe public/anon key only).
- **`.gitignore` Verification (`git check-ignore -v`):**
  - `.env` -> ignored by `.gitignore:2`
  - `.env.local` -> ignored by `.gitignore:6`
  - `.env.staging` -> ignored by `.gitignore:4` (`.env.*`)
- **Frontend Secret Scan (`src/**/*.ts,tsx`):** Zero `service_role` or `sb_secret` occurrences in frontend source.
- **Production Safety Gate:** `isTenantPortalEnabled()` remains **disabled** in production (`PROD === true` returns `false`).

---

## B. Client & Test Runner Staging Configuration (Manual Owner Input Required)

Create a local, Git-ignored `.env.staging` (or session-scoped PowerShell environment variables) in `D:\All APK\DPDC`:

```dotenv
# Dedicated Staging Project ONLY (NEVER use Production URL/keys)
VITE_SUPABASE_URL=https://bvaoveeugtogbdwoblfm.supabase.co
VITE_SUPABASE_ANON_KEY=<PASTE_STAGING_PUBLISHABLE_OR_ANON_KEY_FROM_DASHBOARD>

# Staging Test Guard (required by tests/integration/stagingGuard.ts)
TEST_STAGING_CONFIRMED=true
TEST_STAGING_PROJECT_ALLOWLIST=bvaoveeugtogbdwoblfm

# Optional dev/staging portal flag (NEVER set in production builds)
VITE_ENABLE_TENANT_PORTAL=false
```

> **Where to get `VITE_SUPABASE_ANON_KEY` safely:**  
> Supabase Dashboard -> Project **`bvaoveeugtogbdwoblfm`** -> **Project Settings -> API Keys**. Copy the **Publishable key (`sb_publishable_...`)** or active **Legacy `anon` public key (`eyJ...`)**. **NEVER** copy `service_role` / `sb_secret_...` into any `VITE_` variable or `.env*` file read by Vite.

---

## C. Database Migrations & Edge Function Secrets (Manual Owner Input Required)

1. **Authenticate Supabase CLI & Push Migrations (`001`–`010`) to Staging Only:**
   ```powershell
   Set-Location "D:\All APK\DPDC"
   npx supabase login
   npx supabase link --project-ref bvaoveeugtogbdwoblfm
   npx supabase db push --linked
   ```
   *(Verify `006`, `007`, `008`, `009`, and `010` appear in `npx supabase migration list --linked`.)*

2. **Set Edge Function Server-Side Secrets & Deploy `tenant-login-by-id` to Staging:**
   ```powershell
   # SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY are provided automatically
   # by Supabase Edge runtime, or set explicitly via secrets if needed:
   npx supabase secrets set --project-ref bvaoveeugtogbdwoblfm `
     ALLOWED_CORS_ORIGINS="http://localhost:5173,http://127.0.0.1:5173"

   npx supabase functions deploy tenant-login-by-id --project-ref bvaoveeugtogbdwoblfm --no-verify-jwt
   ```
   *(Note: `--no-verify-jwt` is required because `tenant-login-by-id` is a login endpoint called before the tenant has a JWT; the Edge Function itself enforces CORS allowlist, atomic dual rate-limiting, `service_role` lookup, and Supabase Auth password verification.)*

---

## D. Dedicated Staging Test Accounts & Disposable Data (Manual Owner Input Required)

Create **test-only** accounts in Staging Supabase (`bvaoveeugtogbdwoblfm` -> **Authentication -> Users**):

1. **Dedicated Staging Owner Account (Account A):**
   - Email: e.g. `staging-owner-a+<tag>@gmail.com` (confirmed email)
   - Set a test password in Supabase Dashboard (never commit or paste into repo).
   - Verify `public.users` row has `account_role = 'owner'`.
2. **Dedicated Staging Tenant Account (Account B):**
   - Email: e.g. `staging-tenant-b+<tag>@gmail.com` (**mandatory verified Gmail**, `email_confirmed_at` set).
   - Set a test password via Supabase Auth.
3. **Disposable Staging Property & Active Membership:**
   - Sign in as Owner A in staging, create 1 disposable property (e.g. `Staging Test Villa`), 1 submeter, and 1 resident.
   - Generate a single-use invitation for Tenant B's Gmail + a unique `tenant_login_id` (e.g. `staging-flat-2a`).
   - Accept the invitation as Tenant B (`accept_tenant_invitation`), verifying `public.property_memberships` has `status = 'active'` and `public.users.account_role = 'tenant'`.

For automated live integration tests (`live_supabase.test.ts` & `phase_c1_live_rls.test.ts`), export these **session-only** variables in PowerShell (do not commit):

```powershell
$env:VITE_SUPABASE_URL = "https://bvaoveeugtogbdwoblfm.supabase.co"
$env:VITE_SUPABASE_ANON_KEY = Read-Host "Staging Publishable/Anon Key"
$env:TEST_STAGING_CONFIRMED = "true"
$env:TEST_STAGING_PROJECT_ALLOWLIST = "bvaoveeugtogbdwoblfm"
$env:DPDC_TEST_OWNER_EMAIL = "<staging-owner-email>"
$env:DPDC_TEST_OWNER_PASSWORD = Read-Host "Staging Owner Password" -AsSecureString | ...
$env:DPDC_TEST_TENANT_EMAIL = "<staging-tenant-email>"
$env:DPDC_TEST_TENANT_PASSWORD = Read-Host "Staging Tenant Password" -AsSecureString | ...
```

---

## E. Security Checklist & Verification Commands

- [x] `.env`, `.env.local`, `.env.staging` verified Git-ignored (`git check-ignore -v`).
- [x] Zero `service_role` / `sb_secret` references in `src/`.
- [x] `isTenantPortalEnabled()` remains disabled in production.
- [ ] **Owner Action:** Configure staging `VITE_SUPABASE_ANON_KEY`, push migrations `001`–`010`, deploy `tenant-login-by-id`, and provision staging Owner A + Tenant B accounts.

Once Owner actions above are complete, run:
```powershell
Set-Location "D:\All APK\DPDC"
npx vitest run tests/integration/live_supabase.test.ts tests/integration/phase_c1_live_rls.test.ts
```

**Stopping here per Phase C4 setup instructions — awaiting Owner confirmation before executing live staging tests.**
