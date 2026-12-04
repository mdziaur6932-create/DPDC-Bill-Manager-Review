# DPDC Bill Manager 2.0 — Revised Implementation Roadmap (Security-First Sequence)

**Key Change from Initial Phase A:** Security, identity binding, account isolation, and PostgreSQL RLS are moved to the **earliest** phases (Phases B & C), **before** any Tenant UI or Tenant data access is built.

---

| Phase | Title | Scope & Security Gate | Verification Required Before Next Phase |
| :---: | :--- | :--- | :--- |
| **A** | **Audit & Architecture** *(Current)* | Read-only audit + 7 revised architecture/security/migration docs | Owner explicit approval |
| **B** | **Multi-Property Schema, RLS Foundations & Sync Constraint Fix** | SQL `006` (`users` extensions, `owner_memberships`, `property_memberships`, `floors`, `units`, `tenancies`, `tenant_invitations`, `bill_*`, `announcements`, `notifications`, `sync_metadata` CHECK fix, `ON DELETE RESTRICT` on financials) + **non-recursive RLS helper functions & baseline Owner/Tenant/Manager RLS policies** + Dexie v2 | SQL migration dry-run, `sync_metadata` drift test, cross-owner & cross-tenant RLS test suite |
| **C** | **Auth, Identity Mapping, Account Isolation & Role Guards** | Supabase `auth.uid()` binding in `UserContext`, explicit Owner-verified `dpdc_local_user_id` → `auth.uid()` adoption wizard, logout/account-switch Dexie purge, `authorizationService.ts` repository guards, single-use `tenant_invitations` + `accept_tenant_invitation` RPC, Role Shell (`Owner` vs `Tenant`) | Live 2-account (Owner A, Owner B, Tenant A, Tenant B) RLS & Dexie isolation tests |
| **D** | **Property Hierarchy, Meters & Tenancy Lifecycle** | Floors & Flats UI, multiple main meters per property, `unit_id` meter links, tenancy move-in/move-out readings, Property Selector (`All` vs single property) | Integration tests for multi-property isolation & tenancy transitions |
| **E** | **Dual Billing Engine (Auto + Manual), Approvals & Revisions** | Automatic job wrapper (preserving `engine.ts` untouched), Manual bill builder (`bill_line_items`, `bill_adjustments`), lifecycle (`Draft → Calculated → Pending Approval → Approved → Published → Partially Paid → Paid / Voided`), audited `bill_revisions`, payment corrections/reversals, in-app `notifications` | Regression fixture `৳744.42 / ৳1,055.50 / ৳465.71 = ৳2,265.63` + revision & payment reversal tests |
| **F** | **Tenant Dashboard & Portal** | Mobile-friendly Tenant Dashboard (`My Home`, `My Flat`, `My Meter`, `Current Bill`, `Previous Bills`, `Payment History`, `Outstanding`, `Announcements`, `Download Bill PDF`), EN/BN parity | Component & Playwright E2E tests confirming zero cross-tenant leakage |
| **G** | **Gradual Migration & Property 1 Rollout** | Pre-migration backup, Owner-reviewed Migration Wizard for Property 1 (1 main meter, 3 second-floor flats, 3 submeters, 3 tenants), integrity/snapshot parity checks, Properties 2–5 onboarding readiness | Pre/post count, sum, FK, and snapshot parity = 100% |
| **H** | **Cross-Platform QA & Production Release** | Full Vitest, Security, Playwright E2E, Web/PWA, Capacitor Android (APK/AAB) & Tauri Windows (EXE/NSIS/MSI) verification + real-device/live-cloud sign-off | All automated + real-device/live checks reported accurately |
