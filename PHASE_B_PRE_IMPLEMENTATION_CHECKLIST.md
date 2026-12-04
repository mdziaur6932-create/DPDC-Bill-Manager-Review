# DPDC Bill Manager 2.0 — Phase B Pre-Implementation Checklist

Complete and verify every item below **before** writing Phase B code or migrations:

---

## 1. Repository & Safety Readiness
- [ ] **Owner Approval:** Explicit Owner sign-off on the 7 revised Phase A documents in `docs/upgrade-reports/`.
- [ ] **Git Safety Baseline:** Initialize Git in `D:\All APK\DPDC` (currently `.git` is absent) and commit the clean 1.0 + Phase A baseline so every Phase B–H diff is trackable and reversible.
- [ ] **Pre-Upgrade Backup:** Export a verified `Full Backup` JSON if any local test/real data exists in IndexedDB.

## 2. Environment & Credentials Readiness
- [ ] **Test Supabase Project:** Confirm separate non-production Supabase test credentials (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) for running live 2-account RLS tests (never commit `.env`, never use `service_role` in client bundles).
- [ ] **Test Accounts:** Prepare isolated test accounts (`owner_a`, `owner_b`, `tenant_a`, `tenant_b`) for Phase B/C RLS verification.

## 3. Baseline Automated Tests (Required Before Phase B Edits)
Verify the existing 1.0 baseline passes cleanly before Phase B starts:
- [ ] `npm run typecheck` (`tsc --noEmit`) — 0 errors
- [ ] `npm run test` (`vitest run`) — 46/46 local & mocked tests pass (1 `live_supabase.test.ts` skipped if `.env` absent)
- [ ] `npm run build` (`tsc -b && vite build`) — 0 errors
- [ ] `npm run test:e2e` (`playwright test`) — 1/1 Chromium E2E passes

## 4. Calculation Engine Lock
- [ ] Confirm `src/modules/calculations/engine.ts`, `lrm.ts`, `tariff.ts`, and the Section 10 regression fixture (`Person 1: ৳744.42`, `Person 2: ৳1,055.50`, `Person 3: ৳465.71`, `Total: ৳2,265.63`) remain frozen and protected by CI/Vitest throughout Phases B–H.
