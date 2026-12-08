# Phase C4 — Migration 012 Final Expiry Boundary Remediation Report

**Project:** DPDC Bill Manager  
**Project Root:** `D:\All APK\DPDC`  
**Review Repository:** `https://github.com/mdziaur6932-create/DPDC-Bill-Manager-Review` (base commit `4439b3683f8affcb0b76854b079db2b8baa53dce`)  
**Mode:** LOCAL SOURCE, MIGRATION & TEST REMEDIATION ONLY

---

## 1. Migration Strategy & Assumption

- **Migration Edited:** `supabase/migrations/20261208000003_012_phase_c4_lock_wait_clock_timestamp.sql`
- **Assumption:** Migration `012` has **not** been applied to any remote or local database (staging `bvaoveeugtogbdwoblfm` only has migrations `001`–`005` applied). Therefore, updating Migration `012` directly is safe and preserves a clean linear migration history without modifying `001`–`011`.

---

## 2. Boundary Corrections in Migration 012

1. **`public.finalize_tenant_login_attempt(p_attempt_id UUID, p_succeeded BOOLEAN)`:**
   - Changed expiry check from `< v_now` to:
     ```sql
     IF COALESCE(v_row.expires_at, v_row.attempted_at + INTERVAL '120 seconds') <= v_now THEN
       RETURN FALSE;
     END IF;
     ```
   - Reservations with `expires_at <= v_now` (including exact boundary `expires_at = v_now`) are rejected.
2. **`public.reserve_tenant_login_attempt(...)`:**
   - Changed both pending-reservation counting conditions (`login_key` and `ip_address`) from `>= v_now` to:
     ```sql
     AND COALESCE(expires_at, attempted_at + make_interval(secs => v_ttl_seconds)) > v_now
     ```
   - Ensures an expired reservation at `expires_at = v_now` is not counted as an active pending reservation.
3. **Preserved Security Properties:**
   - `clock_timestamp()` is still captured **only after** acquiring all advisory locks (`reserve_tenant_login_attempt`) or `FOR UPDATE` row locks (`finalize_tenant_login_attempt`, `accept_tenant_invitation`).
   - All function signatures, `SECURITY DEFINER`, `SET search_path = public, pg_temp`, and `service_role`-only `EXECUTE` grants remain unchanged.

---

## 3. Local Verification Results

- **`npm run typecheck` (`tsc --noEmit`):** **PASS** (exit code `0`)
- **`npx vitest run`:** **PASS** (exit code `0`)
  - `Test Files  24 passed | 2 skipped (26)`
  - `Tests       129 passed | 8 skipped (137)`
  - `tests/unit/phase_c4_remediation.test.ts` (`10/10` passed): verifies `<= v_now` in `finalize_tenant_login_attempt`, strict `> v_now` in both `reserve_tenant_login_attempt` pending checks, `clock_timestamp()` post-lock ordering, and boundary simulation at `expires_at = v_now` and `expires_at < v_now`.
  - Skipped live tests: `tests/integration/live_supabase.test.ts` (`6` skipped), `tests/integration/phase_c1_live_rls.test.ts` (`2` skipped).
- **`npm run build` (`tsc -b && vite build`):** **PASS** (exit code `0`, `2161 modules transformed`, built in `6.71s`)

---

## 4. PostgreSQL Runtime & Concurrency Status

- **Status:** **`NOT VERIFIED`** (static SQL assertions and JS simulations do not prove PostgreSQL runtime or lock-wait concurrency behavior; no local `psql` or `docker` PostgreSQL instance is available).

---

## 5. Confirmation

- **No remote database was modified.**
- **No migrations were pushed.**
- **No Edge Functions were deployed.**
- **No live tests were executed.**
- **Production Tenant Portal remains disabled.**
