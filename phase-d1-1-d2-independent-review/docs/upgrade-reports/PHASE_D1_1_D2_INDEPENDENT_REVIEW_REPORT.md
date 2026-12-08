# Independent Review Report — Phase D1.1 Final Correction & Phase D2

**Project Root:** `D:\All APK\DPDC`  
**Mode:** STRICT READ-ONLY INDEPENDENT REVIEW (no source, migration, or config modified)  
**Final Verdict:** **CONDITIONAL PASS**  
**Safe to Begin Phase D3?** **Yes** *(recommended to include the 3 minor Low-severity cleanups below alongside or before D3; Production Tenant Portal remains **DISABLED**)*

---

## 1. Executive Summary

- **Phase D1.1 Final Correction (L-2):** Verified that `generateReportData` (`reportService.ts`), `buildMonthlyWorkbook` & `buildYearlyWorkbook` (`excelExport.ts`), `buildReportPdfHtml` (`pdfExport.ts`), and `ReportsPage.tsx` completely omit Owner-only main-meter balance fields (`previous_balance_paisa`, `remaining_balance_paisa`, `Remaining Balance (BDT)`), `Total Recharge`, `Emergency Deducted`, `Charge Breakdown`, `Recharge History`, and `Reconciliation` for Tenant-scoped reports while preserving Owner reports/exports and Tenant's own billing/payment/outstanding figures.
- **Phase D2 (Localization & Accessibility):** Verified `en.ts`/`bn.ts` 36-key parity for `settings.*`, localized `RoleGuardedRoute` Access Denied banner (`App.tsx`) with `role="alert"` + `aria-live="assertive"`, localized Auth/Invitation panels (`SettingsPage.tsx`) with `aria-live="polite"`, `aria-label`, `autoComplete`, and `aria-hidden="true"` on action icons.
- **Automated Verification:** `npm run typecheck` (`0`), `npx vitest run` (`140` passed, `0` failed, `8` live tests skipped out of `148` total), `npm run build` (`0`).
- **Server-Side / Database Status:** PostgreSQL RLS, live Supabase Auth/memberships, Edge Function `tenant-login-by-id`, and two-session concurrency remain **`NOT VERIFIED`**.

---

## 2. Exact Files Inspected

- `src/modules/reports/reportService.ts` (lines 90–225, 405–506)
- `src/modules/reports/excelExport.ts` (lines 76–325)
- `src/modules/reports/pdfExport.ts` (lines 1–194)
- `src/modules/reports/ReportsPage.tsx` (lines 45–190, 310–350)
- `src/i18n/en.ts` (lines 300–398)
- `src/i18n/bn.ts` (lines 302–400)
- `src/i18n/I18nContext.tsx` (lines 1–40)
- `src/app/App.tsx` (lines 1–50)
- `src/modules/settings/SettingsPage.tsx` (lines 175–525)
- `tests/unit/phase_d1_1_security_hardening.test.tsx` (lines 1–600+)
- `tests/unit/phase_d2_localization_a11y.test.tsx` (lines 1–145)

---

## 3. Findings (Severity, File, Line Numbers, Evidence, Recommendation)

*(Critical: 0 | High: 0 | Medium: 1 | Low: 3 | Informational: 1)*

### Finding M-1 (Medium — Defense-in-Depth) — `generateReportData` Relies on Caller-Provided `tenantContext` Flag
- **File & Lines:** `src/modules/reports/reportService.ts`, lines 142–165.
- **Explanation:** `const isTenantScoped = tenantContext?.accountMode === 'tenant';` determines Tenant scoping from the optional `tenantContext` argument rather than checking `getActiveAccountState().mode === 'tenant'` as a fail-closed guard. While `ReportsPage.tsx` (lines 65–72) derives `isTenant` from `useCurrentUser()`, any direct caller invoking `generateReportData(db, userId, filters)` without `tenantContext` while `activeState.mode === 'tenant'` would bypass Tenant cycle redaction.
- **Recommended Correction:** Inside `generateReportData`, check `getActiveAccountState().mode === 'tenant'` and enforce Tenant scoping fail-closed even if `tenantContext` is omitted.

### Finding L-1 (Low) — `ReportsPage.handleCsvExport` Yearly Tab Retains `'Recharge (BDT)'` Column Header
- **File & Lines:** `src/modules/reports/ReportsPage.tsx`, lines 153–168.
- **Explanation:** `buildYearlyWorkbook` in `excelExport.ts` omits `'Recharge (BDT)'` when `data.isTenantScoped` is true, **but** `handleCsvExport` in `ReportsPage.tsx` (line 156) still outputs `['Month', 'Main Units', 'Submeter Units', 'Diff', 'Recharge (BDT)', 'Payable (BDT)', 'Payments (BDT)']` (showing `0` for `m.rechargePaisa / 100`).
- **Recommended Correction:** Omit `'Recharge (BDT)'` from the yearly CSV export when `isTenant` is true.

### Finding L-2 (Low) — Minor Residual Hardcoded English Strings in `SettingsPage.tsx`
- **File & Lines:** `src/modules/settings/SettingsPage.tsx`, lines 189–190 (`Set VITE_SUPABASE_URL...`), line 405 (`'Select a property first.'`), line 416 (`'Failed to create invite.'`), line 486 (`User <code>...</code>`).
- **Explanation:** Main Auth, Tenant Login, Accept Invitation, and Owner Invitation forms are localized, but these 4 secondary messages/labels remain hardcoded English.
- **Recommended Correction:** Move these 4 strings into `en.ts` / `bn.ts` under `settings.*`.

### Finding L-3 (Low) — `Cloud` Decorative Icon Missing `aria-hidden="true"`
- **File & Lines:** `src/modules/settings/SettingsPage.tsx`, line 179.
- **Explanation:** `LogOut`, `KeyRound`, and `UserPlus` icons have `aria-hidden="true"`, whereas `<Cloud className="h-4 w-4 text-sky-600" />` does not.
- **Recommended Correction:** Add `aria-hidden="true"` to `<Cloud />`.

### Informational I-1 — `SettingsPage` Test Emits React `act(...)` Warning on Mount
- **File & Lines:** `tests/unit/phase_d2_localization_a11y.test.tsx`, lines 118–143.
- **Explanation:** `SettingsPage` runs async `useEffect` (`refreshOwnerTenantData`) on mount in Owner mode, causing a non-failing `act(...)` console warning during the test.

---

## 4. Verification & Test Quality Assessment

### Command Results
- **`npm run typecheck`** (`tsc --noEmit`): **PASS** (exit code `0`)
- **`npx vitest run`**: **PASS** (exit code `0`)
  - **Passed:** `140` tests (`27` test files)
  - **Failed:** `0`
  - **Skipped:** `8` tests (`2` live test files: `tests/integration/live_supabase.test.ts` [`6` skipped], `tests/integration/phase_c1_live_rls.test.ts` [`2` skipped] — **not counted as passed**)
  - **Total:** `148` tests (`29` test files)
- **`npm run build`** (`tsc -b && vite build`): **PASS** (exit code `0`, `2162 modules transformed`, built in `5.88s`)

### Test Quality Review
- **Genuine Behavioral Tests:** `phase_d1_1_security_hardening.test.tsx` executes real Dexie (`fake-indexeddb`) queries, `PersonalInformationRepository.addAttachment`/`removeAttachment`, `generateReportData`, `buildMonthlyWorkbook`, `buildYearlyWorkbook`, `buildReportPdfHtml`, and renders `MetersPage`, `ResidentsPage`, `BillingCyclesPage`, `ReadingsPage`, `PaymentsPage` verifying exact property omission (`!('previous_balance_paisa' in ...)`), Excel sheet/column exclusion, PDF HTML omission, and Owner preservation.
- **Mocked Context:** `useCurrentUser` in `phase_d1_1_security_hardening.test.tsx` and `phase_d2_localization_a11y.test.tsx` uses `vi.mock('@/app/UserContext')`, which is appropriate for component rendering but does not test live Supabase Auth/RLS.

---

## 5. Security Limitations & Regression Risks

- **Client-Side vs. Server-Side:** All Phase D1, D1.1, and D2 protections are client-side UI/service/Dexie guards. Authoritative production security depends on PostgreSQL RLS (`006`–`012`), Edge Function `tenant-login-by-id`, and two-session concurrency, all of which remain **`NOT VERIFIED`**.
- **Production Tenant Portal:** Confirmed **DISABLED** (`isTenantPortalEnabled()` returns `false` in `PROD`).
- **Regression Risks:** None observed in Owner, Guest, offline Dexie, or account isolation (`phase_c2_account_isolation.test.ts` `4/4` passed).

---

## 6. Final Verdict

**Verdict: CONDITIONAL PASS** — **Safe to begin Phase D3** (Bundle Optimization & E2E Test Expansion), with Findings `M-1`, `L-1`, `L-2`, and `L-3` recommended for cleanup. Production Tenant Portal remains **DISABLED**.
