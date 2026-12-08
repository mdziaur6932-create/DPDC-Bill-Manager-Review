# Phase C4 — M-1 Lock-Wait Expiry Remediation Report

**Project:** DPDC Bill Manager  
**Project Root:** `D:\All APK\DPDC`  
**Review Repository:** `https://github.com/mdziaur6932-create/DPDC-Bill-Manager-Review` (base commit `438b746ed7cd91c4c30928c3aec9987994657869`)  
**Mode:** LOCAL SOURCE, MIGRATION & TEST REMEDIATION ONLY

---

## 1. Root Cause

In PostgreSQL, `NOW()` (and `CURRENT_TIMESTAMP`) returns the **transaction-start timestamp** (`transaction_timestamp()`), which remains frozen for the entire duration of a transaction.

In Migration `011` (`20261208000002_011_phase_c4_users_role_immutability.sql`):
- `finalize_tenant_login_attempt()` initialized `v_now TIMESTAMPTZ := NOW()` **before** `SELECT ... FOR UPDATE`. If a transaction waited on the row lock past `expires_at`, the subsequent expiry check still compared `expires_at` against the stale transaction-start timestamp.
- `reserve_tenant_login_attempt()` initialized `v_now TIMESTAMPTZ := NOW()` **before** acquiring `pg_advisory_xact_lock(...)`. If a transaction waited on the advisory lock, `v_window_start`, `v_pending_cutoff`, `v_expires_at`, and `attempted_at` reflected pre-wait time instead of post-lock wall-clock time.
- `accept_tenant_invitation()` checked `v_inv.expires_at <= NOW()` after `SELECT ... FOR UPDATE`. A transaction waiting on the invitation row lock across `v_inv.expires_at` could evaluate expiry using its stale transaction-start time.

---

## 2. Migration Strategy & Exact SQL Changes

- **Migration Used:** New forward-only **Migration 012** (`supabase/migrations/20261208000003_012_phase_c4_lock_wait_clock_timestamp.sql`). Migrations `001`–`011` remain completely untouched.
- **Changes in Migration 012:**
  1. **`public.reserve_tenant_login_attempt(...)`:**
     - Declares `v_now`, `v_window_start`, `v_pending_cutoff`, and `v_expires_at` without initializing them with `NOW()`.
     - Acquires `pg_advisory_xact_lock(hashtext('login:' || v_login))` and (when `v_ip IS NOT NULL`) `pg_advisory_xact_lock(hashtext('ip:' || v_ip))`.
     - **Only after all advisory locks are held**, assigns `v_now := clock_timestamp();` and derives `v_window_start`, `v_pending_cutoff`, and `v_expires_at`.
     - Preserves the 6-parameter signature, thresholds (`5` login / `20` IP / `15` min / `120` sec TTL), and `service_role`-only `EXECUTE` grants.
  2. **`public.finalize_tenant_login_attempt(p_attempt_id UUID, p_succeeded BOOLEAN)`:**
     - Declares `v_now TIMESTAMPTZ;` without initializing with `NOW()`.
     - Locks the row with `SELECT * INTO v_row FROM public.tenant_login_attempts WHERE id = p_attempt_id FOR UPDATE;` and verifies `FOUND` and `v_row.status = 'pending'`.
     - **Only after acquiring the row lock**, assigns `v_now := clock_timestamp();`.
     - Rejects expired reservations (`COALESCE(v_row.expires_at, v_row.attempted_at + INTERVAL '120 seconds') < v_now` -> `RETURN FALSE`), otherwise updates `status`, `succeeded`, and `finalized_at = v_now`.
     - Preserves the 2-argument signature and `service_role`-only `EXECUTE` grants.
  3. **`public.accept_tenant_invitation(p_raw_token TEXT)`:**
     - Declares `v_now TIMESTAMPTZ;` without initializing with `NOW()`.
     - Locks the invitation row with `SELECT * INTO v_inv FROM public.tenant_invitations WHERE token_hash = v_hash FOR UPDATE;`.
     - **Only after acquiring the row lock**, assigns `v_now := clock_timestamp();` and checks `v_inv.expires_at <= v_now` (and sets `accepted_at = v_now`).
     - Preserves `auth.users.email_confirmed_at` verification, single-use protection, revocation checks, `_apply_tenant_role_transition()`, membership upsert, `SECURITY DEFINER`, `SET search_path`, and `authenticated` `EXECUTE` grant.

---

## 3. Test Cases & Local Verification Results

Added 3 new verification tests to `tests/unit/phase_c4_remediation.test.ts` (now `9` tests total in that file) verifying:
- `reserve_tenant_login_attempt` acquires advisory locks before `clock_timestamp()` and recalculates `v_window_start`, `v_pending_cutoff`, and `v_expires_at` afterward, preserving signature and `service_role`-only grants.
- `finalize_tenant_login_attempt` acquires `FOR UPDATE` and validates `status = 'pending'` before `clock_timestamp()`, checks expiry against `v_now`, and preserves 2-arg signature and `service_role`-only grants.
- `accept_tenant_invitation` acquires `FOR UPDATE` before `clock_timestamp()` and checks `v_inv.expires_at <= v_now`, preserving `email_confirmed_at` and `_apply_tenant_role_transition()`.
- Existing tests in `phase_c4_remediation.test.ts` continue to verify expired-reservation rejection (`>120s`), valid finalization, duplicate finalization rejection, `public.users` `L-1` protections, and `stagingGuard` fail-closed checks.

### Command Results
- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit code `0`)
- `npx vitest run`: **PASS**
  - `Test Files  24 passed | 2 skipped (26)`
  - `Tests       128 passed | 8 skipped (136)`
  - **Skipped live tests (not run):** `tests/integration/live_supabase.test.ts` (`6` skipped) and `tests/integration/phase_c1_live_rls.test.ts` (`2` skipped)
- `npm run build` (`tsc -b && vite build`): **PASS** (exit code `0`, `2161 modules transformed`, built in `6.49s`)

---

## 4. PostgreSQL Concurrency Verification Status

- **Status:** **`NOT VERIFIED`** (for real two-session PostgreSQL lock-wait execution).
- **Reason:** Neither `psql` nor `docker` (local Supabase PostgreSQL) is installed in this local environment, so a live two-session PostgreSQL `FOR UPDATE` lock-wait test could not be executed locally.
- **Required Next Step (when Staging push is approved):** Execute a two-session lock-wait check against staging PostgreSQL (`bvaoveeugtogbdwoblfm`) holding a reservation row lock across `expires_at` and confirming `finalize_tenant_login_attempt` returns `FALSE`.

---

## 5. Remaining Risks

1. Live PostgreSQL behavior of Migrations `006`–`012` (including two-session lock-wait concurrency) remains `NOT VERIFIED` until staging push & verification.
2. Live Edge Function `cf-connecting-ip` trust behavior remains `NOT VERIFIED` until Phase C4 staging deployment.

---

## 6. Confirmation

- **No remote database was modified.**
- **No migrations were pushed** (`006`–`012` remain local only).
- **No Edge Functions were deployed.**
- **No live Supabase tests were executed.**
- **Production Tenant Portal remains disabled.**
