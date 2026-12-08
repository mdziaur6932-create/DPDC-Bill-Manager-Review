# Phase C4 — Security Remediation Report (Findings L-1, M-1, M-2, M-3)

**Project:** DPDC Bill Manager  
**Project Root:** `D:\All APK\DPDC`  
**Staging Project Ref:** `bvaoveeugtogbdwoblfm`  
**Mode:** CONTROLLED LOCAL SOURCE & MIGRATION CHANGES ONLY  
**Final Status:** **PASS** *(Local remediation & verification complete; ready for Staging `bvaoveeugtogbdwoblfm` push approval)*

---

## 1. Findings Remediated & Original Risk

| Finding | Original Risk | Remediation Summary |
|---|---|---|
| **L-1** (`public.users` self-delete & owner re-creation) | **Medium** *(upgraded from Low in Critical Findings Verification)* | Replaced `users_self_policy` (`FOR ALL`) with `users_self_select` (`FOR SELECT`) and `users_self_update` (`FOR UPDATE`), revoked `INSERT, DELETE` on `public.users` from `anon, authenticated`, and hardened `prevent_user_role_mutation()` to block direct client updates to both `account_role` and `tenant_login_id`. |
| **M-1** (Expired `pending` rate-limit reservations could be finalized) | **Medium** | Added `expires_at TIMESTAMPTZ` to `public.tenant_login_attempts`, updated `reserve_tenant_login_attempt` to persist `expires_at = v_now + make_interval(secs => v_ttl_seconds)`, and updated `finalize_tenant_login_attempt` to reject expired `pending` rows while preserving its exact 2-argument RPC signature. |
| **M-2** (`accept_tenant_invitation` trusted JWT email claim without SQL confirmation check) | **Medium** | Updated `accept_tenant_invitation` to query `auth.users` by `auth.uid()`, require `email_confirmed_at IS NOT NULL`, and compare `lower(email)` case-insensitively against `v_inv.tenant_gmail`. |
| **M-3** (`phase_c1_live_rls.test.ts` lacked `stagingGuard` & invitation cleanup) | **Medium** | Added `assertStagingTargetOrThrow(process.env)` in `beforeAll` and test bodies, unique UUID-scoped disposable invitation records, and `try/finally` cleanup deleting only created invitation IDs (never deleting by Gmail or `tenant_login_id`). |

---

## 2. Exact Files Created / Modified

1. **Created:** `supabase/migrations/20261208000002_011_phase_c4_users_role_immutability.sql`
2. **Modified:** `tests/integration/phase_c1_live_rls.test.ts`
3. **Created:** `tests/unit/phase_c4_remediation.test.ts`
4. **Created:** `docs/upgrade-reports/PHASE_C4_SECURITY_REMEDIATION_REPORT.md`

*(Historical migrations `001`–`010` were NOT modified.)*

---

## 3. Migration 011 Purpose & Ordering

- **Full Filename:** `supabase/migrations/20261208000002_011_phase_c4_users_role_immutability.sql`
- **Dependencies & Ordering:**
  - Timestamp `20261208000002` orders strictly after `20261208000001_010_phase_c3_rate_limit_reservation.sql` (`010`).
  - Depends on `public.users`, `users_self_policy` (`001`), `account_role`, `tenant_login_id`, `prevent_user_role_mutation`, `accept_tenant_invitation` (`006`/`007`), `dpdc_role_transitioner` (`007`), and `public.tenant_login_attempts`, `reserve_tenant_login_attempt`, `finalize_tenant_login_attempt` (`008`/`010`).
  - Safe for both a fresh database (`001`–`011`) and the existing staging database (currently at `001`–`005`, pending `006`–`011`).

---

## 4. SQL Security Changes

1. **`public.users` RLS & Grants (L-1):**
   - `DROP POLICY IF EXISTS users_self_policy ON public.users;`
   - `CREATE POLICY users_self_select ON public.users FOR SELECT TO authenticated USING (auth.uid() = id);`
   - `CREATE POLICY users_self_update ON public.users FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);`
   - `REVOKE INSERT, DELETE ON public.users FROM anon, authenticated;`
   - `GRANT SELECT, UPDATE ON public.users TO authenticated;`
   - `GRANT ALL ON public.users TO service_role;`
   - `handle_new_auth_user()` (`SECURITY DEFINER`, owned by `postgres`, `AFTER INSERT ON auth.users`) continues to provision Owner profiles normally.
   - `prevent_user_role_mutation()` uses `current_user NOT IN ('dpdc_role_transitioner', 'service_role', 'postgres', 'supabase_admin')` and blocks client changes to both `account_role` and `tenant_login_id`, while permitting normal profile updates (`full_name`, `language`, `theme`).
2. **Reservation Expiry Consistency (M-1):**
   - `ALTER TABLE public.tenant_login_attempts ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;`
   - `reserve_tenant_login_attempt(...)` computes `v_ttl_seconds := GREATEST(10, COALESCE(p_reservation_ttl_seconds, 120))` and stores `expires_at = v_now + make_interval(secs => v_ttl_seconds)`. Because `expires_at` is stored on the row, a custom `p_reservation_ttl_seconds` passed at reservation time can never silently disagree with `finalize_tenant_login_attempt`.
   - `finalize_tenant_login_attempt(p_attempt_id UUID, p_succeeded BOOLEAN)` preserves `FOR UPDATE` row locking and `status <> 'pending'` duplicate-finalization protection, and rejects expired reservations where `COALESCE(v_row.expires_at, v_row.attempted_at + INTERVAL '120 seconds') < v_now` (returning `FALSE`, preventing finalization as `'succeeded'` or `'failed'`).
3. **Confirmed Email Verification in `accept_tenant_invitation` (M-2):**
   - Queries `auth.users` using `v_uid := auth.uid()` inside `SECURITY DEFINER` (`SET search_path = public, extensions, pg_temp`), requires `email_confirmed_at IS NOT NULL`, and checks `lower(v_inv.tenant_gmail) <> v_confirmed_email`. Google OAuth and verified Gmail accounts have `email_confirmed_at IS NOT NULL` and continue working normally.

---

## 5. Test Changes

- **`tests/integration/phase_c1_live_rls.test.ts` (M-3):**
  - Imports and invokes `assertStagingTargetOrThrow(process.env)` in `beforeAll` and inside both `it(...)` blocks (requiring `TEST_STAGING_CONFIRMED=true` and `TEST_STAGING_PROJECT_ALLOWLIST=bvaoveeugtogbdwoblfm`).
  - Adds live assertions that a Tenant cannot `DELETE` or `INSERT` a `public.users` row.
  - Generates unique UUIDs (`wrongInvId`, `validInvId`, `wrong-${uuidv4()}@example.invalid`) and cleans up only `createdInvitationIds` (scoped with `.in('id', createdInvitationIds).eq('invited_by', ownerUid)`) inside `try/finally`, plus signs out both clients.
- **`tests/unit/phase_c4_remediation.test.ts` (New — 6 tests):**
  - Verifies `011` SQL policies, `REVOKE INSERT, DELETE`, `account_role` + `tenant_login_id` trigger protection, and `handle_new_auth_user` preservation.
  - Verifies `accept_tenant_invitation` `auth.users.email_confirmed_at` check and `_apply_tenant_role_transition` preservation.
  - Verifies `finalize_tenant_login_attempt` 2-arg signature, expired-reservation rejection (SQL + runtime simulation >120s), duplicate-finalization rejection, and `service_role`-only grants.
  - Verifies `phase_c1_live_rls.test.ts` staging guard fail-closed behavior and cleanup logic.

---

## 6. RPC Signature & Application Compatibility

- `reserve_tenant_login_attempt(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER)` -> **Unchanged signature**; matches `supabase/functions/tenant-login-by-id/index.ts`.
- `finalize_tenant_login_attempt(UUID, BOOLEAN)` -> **Unchanged signature**; matches `supabase/functions/tenant-login-by-id/index.ts`. No stale overloads created.
- `accept_tenant_invitation(TEXT)` -> **Unchanged signature**; matches `src/services/tenantInviteService.ts`.

---

## 7. Permission & RLS Verification

- `public.users`: `anon` and `authenticated` cannot `INSERT` or `DELETE`; `authenticated` can `SELECT`/`UPDATE` own row (`auth.uid() = id`), with `account_role` and `tenant_login_id` protected by `trg_prevent_user_role_mutation`; `service_role` has `ALL`.
- `reserve_tenant_login_attempt` & `finalize_tenant_login_attempt`: `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;`.
- `accept_tenant_invitation`: `REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated;`.

---

## 8. Local Verification Results

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit code `0`) |
| Vitest Suite | `npx vitest run` | **PASS** (`Test Files 24 passed \| 2 skipped (26)`; `Tests 125 passed \| 8 skipped (133)` — `live_supabase.test.ts` (6) & `phase_c1_live_rls.test.ts` (2) confirmed skipped without credentials) |
| Production Build | `npm run build` (`tsc -b && vite build`) | **PASS** (exit code `0`, `2161 modules transformed`, built in `6.63s`) |

---

## 9. Remaining Limitations

- Live PostgreSQL execution of Migration `011` (and `006`–`010`) and live `cf-connecting-ip` header behavior on `tenant-login-by-id` remain to be verified on Staging (`bvaoveeugtogbdwoblfm`) once push & deploy are approved.

---

## 10. Final Confirmation

- **No remote database was modified.**
- **No migrations were pushed** (`006`–`011` remain local only).
- **No Edge Functions were deployed.**
- **No live tests were executed.**
- **Production Tenant Portal remains disabled** (`isTenantPortalEnabled()` returns `false` in `PROD`).
