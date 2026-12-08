# Phase D1 — Independent Code Review Report

**Project Root:** `D:\All APK\DPDC`  
**Review Scope:** Phase D1 (Tenant Dashboard & Role-Aware Read-Only UI) — Evidence-Based Read-Only Audit  
**Final Verdict:** **CONDITIONAL PASS** *(Local client-side UI, service scoping, and repository mutation guards pass with minor Low-severity gaps; Server-side PostgreSQL RLS & live Supabase verification remain **`NOT VERIFIED`**)*

---

## 1. Executive Summary

Phase D1 introduces `src/services/tenantScopeService.ts`, membership loading in `UserContext.tsx`, repository/billing mutation guards, a dedicated read-only Tenant Dashboard (`DashboardPage.tsx` + `dashboardService.ts`), Tenant-scoped report generation (`reportService.ts` + `ReportsPage.tsx`), and role-aware read-only UI across 7 Tenant-accessible pages.

- **Client-side Tenant scoping & mutation protection:** **Strong** (with 2 minor Low-severity gaps documented in Section 13).
- **Owner & Guest regression:** **Preserved** (`loadDashboardData`, `BaseRepository`, `ReportsPage` Owner tabs unchanged).
- **Offline & Account Isolation:** **Preserved** (`accountDbManager.ts` per-account DB naming + epoch invalidation unchanged; `phase_c2_account_isolation.test.ts` passes `4/4`).
- **Live PostgreSQL RLS, Edge Function, & Two-Session Concurrency:** **`NOT VERIFIED`** (deferred; must NOT be treated as verified by client-side guards).

---

## 2. Reviewed Files

- `src/services/tenantScopeService.ts` (lines 1–171)
- `src/app/UserContext.tsx` (lines 1–163)
- `src/database/repositories.ts` (lines 1–528)
- `src/database/meterRepositories.ts` (lines 1–509)
- `src/modules/billing/billingService.ts` (lines 1–517)
- `src/modules/dashboard/dashboardService.ts` (lines 1–517)
- `src/modules/dashboard/DashboardPage.tsx` (lines 1–260+)
- `src/modules/reports/reportService.ts` (lines 1–502)
- `src/modules/reports/ReportsPage.tsx` (lines 1–491)
- `src/modules/properties/PropertiesPage.tsx` (lines 1–355)
- `src/modules/meters/MetersPage.tsx` (lines 1–780)
- `src/modules/residents/ResidentsPage.tsx` (lines 1–430)
- `src/modules/billing/BillingCyclesPage.tsx` (lines 1–435)
- `src/modules/readings/ReadingsPage.tsx` (lines 1–345)
- `src/modules/payments/PaymentsPage.tsx` (lines 1–284)
- `tests/unit/phase_d1_tenant_dashboard.test.tsx` (lines 1–520)

---

## 3. Architecture and Data Flow

1. **Session & Role Resolution (`UserContext.tsx` lines 64–120):**
   - On auth state change, `logoutAndIsolateAccount()` closes the active Dexie handle and increments `accountEpoch`.
   - `fetchAuthenticatedUserProfile(client)` reads `account_role` from `public.users`; `getAuthoritativeAuthUserId(client)` revalidates `auth.uid()`.
   - When `resolvedRole === 'tenant'`, `fetchActiveMemberships(client)` (`identityService.ts` lines 72–88) fetches `property_memberships` where `user_id = uid AND status = 'active'`, revalidates `auth.uid()` + `accountEpoch`, activates `dpdc_pim_${uid}`, and exposes `tenantMemberships` on `UserContextValue`.
2. **Scope Resolution (`tenantScopeService.ts` lines 49–97):**
   - `resolveAuthoritativeTenantScope({ userId, memberships })` checks `getActiveAccountState()`, throws `TenantAuthorizationError` if `activeState.mode === 'tenant'` and `userId !== activeState.authUid`, and builds `propertyIds`, `meterIds`, and `residentIds` strictly from `m.user_id === effectiveUserId && m.role === 'tenant' && m.status === 'active'`.
3. **Read & Write Paths:**
   - **Reads:** Tenant-mode pages pass `tenantMemberships` into `resolveAuthoritativeTenantScope` and filter Dexie queries with `filterTenant*()`.
   - **Writes:** `BaseRepository` (`create`, `update`, `softDelete`, `restore`, `permanentDelete`), `ResidentRepository` (`assignSubmeter`, `permanentDelete`), and `billingService` (`createValidatedBillingCycle`, `createValidatedRecharge`, `calculateAndSaveDraftCycle`, `finalizeBillingCycle`, `recordValidatedPayment`) call `assertCanMutateAccountData()`, throwing `TenantReadOnlyError` when `getActiveAccountState().mode === 'tenant'`.

---

## 4. Tenant Identity Verification

- **Authenticated Session Resolution:** In `UserContext.tsx` (lines 86–112), `authUserId` and `resolvedRole` come from Supabase session + `public.users` profile, with least-privilege fallback `'tenant'` if profile fetch fails (line 93).
- **Mismatched Client `userId`:** In `tenantScopeService.ts` (lines 58–70), when `activeState.mode === 'tenant'`, passing a `userId !== activeState.authUid` throws `TenantAuthorizationError`. If `activeState.authUid` is null, `isActive` is `false` (fail-closed empty scope).

---

## 5. Read Scope Verification (`filterTenant*`)

Examined all 7 functions in `src/services/tenantScopeService.ts` (lines 99–171):
- `filterTenantProperties` (lines 99–105): `p.deleted_at === null && scope.propertyIds.has(p.id)` — **Valid**.
- `filterTenantMeters` (lines 107–113): `m.deleted_at === null && scope.meterIds.has(m.id)` — **Valid** (matches SQL `can_tenant_read_meter`).
- `filterTenantResidents` (lines 115–121): `r.deleted_at === null && scope.residentIds.has(r.id)` — **Valid** (matches SQL `can_tenant_read_resident`).
- `filterTenantReadings` (lines 123–129): `r.deleted_at === null && scope.meterIds.has(r.meter_id)` — **Valid** (matches SQL `meter_readings_tenant_select`).
- `filterTenantBillingCycles` (lines 131–141): `c.deleted_at === null && (c.status === 'finalized' || c.status === 'closed') && scope.propertyIds.has(c.property_id)` — **Valid** (blocks `draft`/`calculated` cycles, matches SQL `billing_cycles_tenant_select`).
- `filterTenantBillResults` (lines 143–157): `b.deleted_at === null`, enforces `allowedCycleIds.has(b.billing_cycle_id)` when provided, and matches `scope.meterIds.has(b.meter_id) || (b.resident_id !== null && scope.residentIds.has(b.resident_id))` — **Valid** (matches SQL `can_tenant_read_bill`).
- `filterTenantPayments` (lines 159–171): `p.deleted_at === null`, matches `(p.resident_id !== null && scope.residentIds.has(p.resident_id)) || (p.bill_result_id !== null && Boolean(allowedBillIds?.has(p.bill_result_id)))` — **Valid** (matches SQL `can_tenant_read_payment`).
- All 7 return `[]` immediately when `!scope.isActive` (inactive, suspended, or revoked memberships).

---

## 6. Mutation Protection Verification

- `BaseRepository` (`src/database/repositories.ts`): `create` (line 80), `update` (line 129), `softDelete` (line 165), `restore` (line 213), `permanentDelete` (line 257) all call `assertCanMutateAccountData()`.
- `ResidentRepository` (`src/database/meterRepositories.ts`): `assignSubmeter` (line 278) and `permanentDelete` (line 379) call `assertCanMutateAccountData()`. (`MeterReadingRepository.recordReading`/`correctReading` delegate to `super.create`/`super.update`.)
- `billingService.ts`: `createValidatedBillingCycle` (line 61), `createValidatedRecharge` (line 95), `calculateAndSaveDraftCycle` (line 333), `finalizeBillingCycle` (line 413), `recordValidatedPayment` (line 487) all call `assertCanMutateAccountData()`.
- **Gap (Low):** `PersonalInformationRepository.addAttachment` (line 413) and `removeAttachment` (line 487) in `src/database/repositories.ts` write to `information_attachments` / `attachment_blobs` without calling `assertCanMutateAccountData()` directly (mitigated by `App.tsx` `RoleGuardedRoute` blocking `/pim/*` and `getById` ownership check).

---

## 7. Dashboard and Reports Verification

- **Dashboard (`dashboardService.ts` lines 430–517, `DashboardPage.tsx` lines 60–239):**
  - `loadTenantDashboardData` queries ONLY `properties`, `meters`, `meter_readings`, `billing_cycles`, `bill_results`, and `payments`. It **never queries** `recharges`, `charge_items`, `tariff_slabs`, `personal_information`, `pim_categories`, or `information_attachments`.
  - Owner KPIs, recharge summaries, emergency deductions, and PIM summaries are neither loaded nor rendered in Tenant mode.
- **Reports (`reportService.ts` lines 142–220, `ReportsPage.tsx` lines 50–96):**
  - When `tenantContext?.accountMode === 'tenant'`, `generateReportData` sets `recharges = []`, `charges = []`, `tariffs = []` without querying those tables, and filters all remaining tables through `filterTenant*()`.
  - `ReportsPage.tsx` hides `Recharges`, `Emergency Credit`, `Tariffs & Charges`, and `Reconciliation` tabs when `isTenant === true`.

---

## 8. Cross-Tenant Isolation Findings

- Tenant A cannot access Tenant B's `properties`, `meters`, `residents`, `meter_readings`, `billing_cycles`, `bill_results`, or `payments` via `loadTenantDashboardData`, `generateReportData`, or any Tenant-scoped page (`PropertiesPage`, `MetersPage`, `ResidentsPage`, `BillingCyclesPage`, `ReadingsPage`, `PaymentsPage`).
- Suspended, revoked, or non-tenant memberships are excluded by `resolveAuthoritativeTenantScope`.

---

## 9. Test Quality and Coverage (`tests/unit/phase_d1_tenant_dashboard.test.tsx`)

- **Real Code Executed (against `fake-indexeddb` Dexie):** `loadDashboardData`, `loadTenantDashboardData`, `generateReportData`, `resolveAuthoritativeTenantScope`, `assertCanMutateAccountData`, `filterTenant*`, `createRepositories`, `ResidentRepository`, `billingService.*`, `isTenantPortalEnabled`, `DashboardPage`, `PropertiesPage`, `ReportsPage`.
- **Mocked:** `@/app/UserContext` (`useCurrentUser`) is mocked via `vi.mock` for React component render tests.
- **Covered:** Owner/Guest dashboard regression, cross-tenant `TenantAuthorizationError`, inactive/suspended membership denial, Tenant UI hiding Owner cards/buttons/tabs, repository & billing `TenantReadOnlyError`, `isTenantPortalEnabled()` `PROD` gate.
- **Test Gaps Identified:**
  - **Gap T-1 (Low):** Component-level render tests in Tenant mode were executed for `DashboardPage`, `PropertiesPage`, and `ReportsPage`, but not yet for `MetersPage`, `ResidentsPage`, `BillingCyclesPage`, `ReadingsPage`, and `PaymentsPage`.
  - **Gap T-2 (`NOT VERIFIED`):** Live `UserContext` + Supabase `fetchActiveMemberships` + PostgreSQL RLS integration remains `NOT VERIFIED` until deferred Phase C4 live/PostgreSQL verification.

---

## 10. Owner / Guest Regression Review

- Verified unchanged: `loadDashboardData`, Owner/Guest `DashboardPage` view, Owner CRUD buttons on all pages, Owner report tabs, and `BaseRepository` / `billingService` writes when `mode` is `'owner'` or `'guest'` (`25/25` local test files passed, `134/134` local tests passed).

---

## 11. Offline and Account Isolation Review

- `accountDbManager.ts` isolates each authenticated user into `dpdc_pim_${authUid}` and increments `accountEpoch` on `logoutAndIsolateAccount()`.
- `phase_c2_account_isolation.test.ts` (`4/4` passed) and `phase_c2_remediation.test.tsx` (`2/2` passed) confirm logout cleanup, account switching, stale async epoch rejection, and Tenant sync push blocking.

---

## 12. Security Limitations

| Layer | Status | Authority |
|---|---|---|
| Client-side UI protection (`DashboardPage`, `App.tsx`, `PropertiesPage`, etc.) | **PASS (UX/Defense-in-Depth)** | Not a security boundary against direct API/DB calls. |
| Client-side service/repository guards (`tenantScopeService`, `BaseRepository`, `billingService`) | **PASS (Local)** | Protects local Dexie store; not a server boundary. |
| Server-side Edge Function (`tenant-login-by-id`) | **`NOT VERIFIED` (Live)** | Unit-tested in-memory only. |
| PostgreSQL RLS & two-session concurrency (`006`–`012`) | **`NOT VERIFIED` (Live)** | Authoritative production boundary; deferred. |

---

## 13. Findings (Critical / High / Medium / Low)

*(Critical: 0 | High: 0 | Medium: 0 | Low: 3)*

1. **Finding L-1 (Low) — `PersonalInformationRepository` Attachment Methods Lack `assertCanMutateAccountData()`**
   - **Location:** `src/database/repositories.ts` — `addAttachment` (line 413) and `removeAttachment` (line 487).
   - **Explanation:** These two methods write to `information_attachments` and `attachment_blobs` directly without calling `assertCanMutateAccountData()` (unlike `create`/`update`/`softDelete`/`restore`/`permanentDelete`).
   - **Recommended Correction:** Add `assertCanMutateAccountData();` at the start of `addAttachment` and `removeAttachment` in a future cleanup.
2. **Finding L-2 (Low) — `BillingCyclesPage` Displays Cycle-Level `previous_balance_paisa` / `remaining_balance_paisa`**
   - **Location:** `src/modules/billing/BillingCyclesPage.tsx` (lines 204–210).
   - **Explanation:** Mirrors PostgreSQL RLS `billing_cycles_tenant_select` (which exposes finalized `billing_cycles` rows of the assigned property), though if landlord main-meter balance should be hidden from Tenants, those two fields can be hidden when `isTenant === true`.
3. **Finding L-3 (Low) — Missing Component Render Tests for 5 Read-Only Pages**
   - **Location:** `tests/unit/phase_d1_tenant_dashboard.test.tsx`.
   - **Explanation:** `DashboardPage`, `PropertiesPage`, and `ReportsPage` have Tenant render tests, while `MetersPage`, `ResidentsPage`, `BillingCyclesPage`, `ReadingsPage`, and `PaymentsPage` are verified by code inspection only.

---

## 14. Required Corrections

- **Blocking corrections for Phase D1:** **None.**
- **Recommended non-blocking cleanups:** Add `assertCanMutateAccountData()` to `addAttachment`/`removeAttachment` (`src/database/repositories.ts`), optionally hide main-meter balance fields on `BillingCyclesPage` for Tenants, and add component render tests for the remaining 5 Tenant-accessible pages.

---

## 15. Final Verdict

**Verdict: CONDITIONAL PASS**

Phase D1 client-side Tenant Dashboard, role-aware read-only UI, service-layer scoping, and repository mutation guards are cleanly implemented and locally verified (`npm run typecheck`, `npx vitest run`, `npm run build` all pass). Production Tenant Portal remains **DISABLED** (`NOT VERIFIED` for live PostgreSQL RLS and Edge runtime).
