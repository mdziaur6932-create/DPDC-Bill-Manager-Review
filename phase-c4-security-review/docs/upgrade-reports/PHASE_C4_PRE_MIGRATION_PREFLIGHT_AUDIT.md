# Phase C4 — Pre-Migration Read-Only Preflight Audit

**Project:** DPDC Bill Manager  
**Project Root:** `D:\All APK\DPDC`  
**Expected Staging Project Ref:** `bvaoveeugtogbdwoblfm`  
**Mode:** STRICT READ-ONLY PREFLIGHT AUDIT (no `supabase link`, `db push`, `functions deploy`, DB writes, or live tests executed)

---

## Executive Summary

| Check Area | Status | Summary |
|---|---|---|
| 1. Supabase Project Identity | **PASS** | `supabase/.temp/project-ref`, `supabase/config.toml`, and CLI `--linked` target all confirm `dpdc-bill-manager-staging` (`bvaoveeugtogbdwoblfm`). |
| 2. Migration Inventory & History (001–010) | **PASS** | All 10 migrations (`001`–`010`) exist locally; `001`–`005` are applied remotely; `006`–`010` are pending. |
| 3. Migration Dry-Run (`db push --dry-run --linked`) | **PASS** | Dry-run succeeded cleanly (`dryRun: true`, `upToDate: false`); confirms only `006`–`010` would be pushed. |
| 4. Edge Function Deployment & Secrets State | **PASS (Audit) / BLOCKER (Pre-C4)** | `npx supabase functions list` shows `0` deployed functions (`tenant-login-by-id` not yet deployed); `npx supabase secrets list` shows `0` custom secrets (`ALLOWED_CORS_ORIGINS` not yet set). |
| 5. Test Environment & Vitest Configuration | **FAIL (Config Gap / Blocker)** | `vitest.config.ts` does not automatically load `.env.staging`; `live_supabase.test.ts` and `phase_c1_live_rls.test.ts` use different credential variable names; setup guide PowerShell placeholder was truncated. |
| 6. Production & Gitignore Safety | **PASS** | `.env`, `.env.local`, `.env.staging` are Git-ignored; zero `service_role` / `sb_secret` in `src/`; `isTenantPortalEnabled()` remains `false` in production (`PROD === true`). |

---

## 1. Supabase Project Identity — **PASS**

- `supabase/.temp/project-ref`: `bvaoveeugtogbdwoblfm`
- `supabase/config.toml`:
  - `project_id = "dpdc-bill-manager-staging"`
  - `site_url = "http://localhost:5173"`
  - `additional_redirect_urls = ["http://127.0.0.1:4173"]`
- Read-only CLI target confirmed across `migration list --linked`, `db push --dry-run --linked`, `secrets list`, and `functions list`:
  - `project_ref`: `bvaoveeugtogbdwoblfm`
  - `project_name`: `dpdc-bill-manager-staging`
  - Note: Supabase CLI emits deprecation warning `Warning: --linked is deprecated and will be removed in v4. Use --remote instead`.

---

## 2. Migration Inventory & Remote History — **PASS**

All 10 migrations (`001`–`010`) are present in `supabase/migrations/`. No migrations newer than `010` exist.

| # | Migration Filename | Remote Status (`npx supabase migration list --linked`) |
|---|---|---|
| 001 | `20261206172501_001_initial_schema.sql` | Applied (`20261206172501`) |
| 002 | `20261206172502_002_phase4_meters_assignments.sql` | Applied (`20261206172502`) |
| 003 | `20261206172503_003_phase6_billing_workflow.sql` | Applied (`20261206172503`) |
| 004 | `20261206172504_004_phase7_pim_enhancements.sql` | Applied (`20261206172504`) |
| 005 | `20261206172505_005_phase11_cloud_sync_rls_storage.sql` | Applied (`20261206172505`) |
| 006 | `20261207000001_006_phase_c1_identity_memberships_rls.sql` | **Pending** (not yet applied) |
| 007 | `20261207000002_007_phase_c1_role_transition_fix.sql` | **Pending** (not yet applied) |
| 008 | `20261207000003_008_phase_c3_invitations_and_login.sql` | **Pending** (not yet applied) |
| 009 | `20261207000004_009_phase_c3_rate_limit_atomic.sql` | **Pending** (not yet applied) |
| 010 | `20261208000001_010_phase_c3_rate_limit_reservation.sql` | **Pending** (not yet applied) |

---

## 3. Migration Dry-Run (`db push --dry-run --linked`) — **PASS**

Command executed: `npx supabase db push --dry-run --linked` (exit code `0`)

- Confirmed CLI supports `--dry-run` (`DRY RUN: migrations will *not* be pushed to the database.`).
- Confirmed exact pending list (`upToDate: false`, `dryRun: true`):
  1. `20261207000001_006_phase_c1_identity_memberships_rls.sql`
  2. `20261207000002_007_phase_c1_role_transition_fix.sql`
  3. `20261207000003_008_phase_c3_invitations_and_login.sql`
  4. `20261207000004_009_phase_c3_rate_limit_atomic.sql`
  5. `20261208000001_010_phase_c3_rate_limit_reservation.sql`

---

## 4. Edge Function & Secrets Audit — **PASS (Audit) / BLOCKER (Pre-C4)**

### Remote Deployment Status
- `npx supabase functions list`: `{"functions":[]}` — `tenant-login-by-id` is **not yet deployed** on `bvaoveeugtogbdwoblfm`.
- `npx supabase secrets list`: `{"secrets":[]}` — no custom Edge Function secrets are currently set on `bvaoveeugtogbdwoblfm`.
  *(Note: `npx supabase secrets list --linked` is not a valid flag in the installed CLI; `npx supabase secrets list` without `--linked` queries the linked project.)*

### `tenant-login-by-id` Environment & JWT Requirements
Inspected `supabase/functions/tenant-login-by-id/index.ts` and `handler.ts`:
- **Built-in Supabase runtime variables** (automatically injected by Supabase Edge Runtime):
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_ANON_KEY`
- **Optional custom secret:**
  - `ALLOWED_CORS_ORIGINS` (comma-separated origins; defaults in code include `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost`, `https://localhost`, `capacitor://localhost`, `tauri://localhost`). If any external staging web domain is tested, it must be added to `ALLOWED_CORS_ORIGINS`.
- **`--no-verify-jwt` justification:**
  - `tenant-login-by-id` is a **pre-authentication** login endpoint (`loginId` + `password` -> session tokens). Unauthenticated tenants do not hold a Supabase JWT prior to calling it, so deploying with `--no-verify-jwt` is required and expected.

---

## 5. Test Environment & Vitest Configuration — **FAIL (Configuration Gaps)**

### Finding A: Vitest Does Not Automatically Load `.env.staging`
- `vitest.config.ts` uses Vitest's default `test` mode without an `envFile` or `mode: 'staging'` override.
- Running `npx vitest run` loads `.env`, `.env.local`, `.env.test`, and `.env.test.local`, **not** `.env.staging`.
- To run live integration tests against staging, either:
  - Pass `--mode staging` (`npx vitest run --mode staging ...`), **or**
  - Populate the required environment variables directly in the current PowerShell session.

### Finding B: Required Environment Variables Differ Across Integration Test Files
- **`tests/integration/stagingGuard.ts`** requires:
  - `VITE_SUPABASE_URL` (`https://bvaoveeugtogbdwoblfm.supabase.co`)
  - `TEST_STAGING_CONFIRMED=true`
  - `TEST_STAGING_PROJECT_ALLOWLIST=bvaoveeugtogbdwoblfm`
  - (Optional safety guards checked if set: `TEST_PRODUCTION_PROJECT_REFS`, production name detection)
- **`tests/integration/live_supabase.test.ts`** requires:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `TEST_USER_A_EMAIL`
  - `TEST_USER_A_PASSWORD`
  - `TEST_USER_B_EMAIL`
  - `TEST_USER_B_PASSWORD`
- **`tests/integration/phase_c1_live_rls.test.ts`** requires:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `DPDC_TEST_OWNER_EMAIL`
  - `DPDC_TEST_OWNER_PASSWORD`
  - `DPDC_TEST_TENANT_EMAIL`
  - `DPDC_TEST_TENANT_PASSWORD`

### Finding C: Corrected Session-Only PowerShell Secret Prompt
Any interactive session setup in PowerShell should use `.NET` `NetworkCredential` conversion (never printing or persisting secrets to disk):

```powershell
$sec = Read-Host "Enter secret" -AsSecureString
$env:VAR_NAME = [System.Net.NetworkCredential]::new('', $sec).Password
```

---

## 6. Production & Gitignore Safety — **PASS**

- `.gitignore` excludes `.env`, `.env.local`, `.env.*`, `*.local` (verified via `git check-ignore -v` on `.env`, `.env.local`, `.env.staging`).
- Zero occurrences of `service_role` or `sb_secret` in `src/`.
- `isTenantPortalEnabled()` remains disabled in production (`PROD === true` -> `false`).

---

## Remaining Blockers Before Live Phase C4 Execution

1. **Pending Migrations (`006`–`010`):** Migrations `006` through `010` are not yet applied to `bvaoveeugtogbdwoblfm`.
2. **Edge Function Deployment:** `tenant-login-by-id` is not yet deployed on `bvaoveeugtogbdwoblfm` (`--no-verify-jwt` required).
3. **CORS Secret (if non-localhost staging origin is used):** `ALLOWED_CORS_ORIGINS` is not yet configured in staging secrets.
4. **Test Credentials & Env Loading:** Session environment variables (or `--mode staging` with `.env.staging` + session-only test account credentials for both `TEST_USER_A_*`/`TEST_USER_B_*` and `DPDC_TEST_OWNER_*`/`DPDC_TEST_TENANT_*`) must be supplied before running live tests.

---

## Action Confirmation

- **No migrations were pushed** (`db push` was run with `--dry-run` only).
- **No Edge Functions were deployed.**
- **No secrets or database records were modified.**
- **No live security tests or Phase C5 work was started.**
