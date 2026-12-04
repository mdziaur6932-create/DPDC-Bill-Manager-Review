# DPDC Bill Manager 2.0 — Implementation Roadmap (Phases B–I)

Each phase requires explicit verification before proceeding to the next. **Phase A stops here for Owner approval.**

---

| Phase | Title | Key Deliverables | Exit Criteria |
| :---: | :--- | :--- | :--- |
| **A** | **Repository Audit & Architecture** *(Current)* | 8 architecture docs + `PHASE_A_REPORT.md` | Owner reviews and approves plan |
| **B** | **Multi-Property Foundation** | Dexie v2 + SQL `006`: `owner_memberships`, `property_memberships`, `floors`, `units`, `tenancies`, Property 1..N UI, Floors & Flats management | Unit & integration tests for hierarchy & backward-compatible migration |
| **C** | **Auth & Role-Based Access** | Supabase-bound `UserContext`, `authorizationService.ts`, `tenant_invitations` (single-use token), account-switch/logout Dexie isolation, Role Shell (`Owner` vs `Tenant`) | Security unit tests + invitation acceptance & rejection tests |
| **D** | **Meter & Billing Relationships** | Multi-main-meter per property, `unit_id` meter links, tenancy move-in/move-out readings, property-scoped cycles & Property Selector | Integration tests for multi-property isolation & tenancy lifecycle |
| **E** | **Manual & Automatic Billing** | Automatic job wrapper (using existing `engine.ts`), Manual bill builder (`bill_line_items`, `bill_adjustments`), lifecycle (`Draft → Calculated → Pending Approval → Approved → Published → Partially Paid → Paid / Voided`), `bill_revisions`, in-app `notifications` | Regression fixture `৳744.42 / ৳1,055.50 / ৳465.71 = ৳2,265.63` passes; revision audit tests pass |
| **F** | **Tenant Dashboard & Portal** | Mobile-friendly Tenant Dashboard (`My Home`, `My Flat`, `My Meter`, `Current Bill`, `Previous Bills`, `Payment History`, `Outstanding`, `Announcements`, `Download Bill PDF`), EN/BN parity | Component & Playwright E2E tests for Tenant view isolation |
| **G** | **Cloud, Security & Sync** | Strict Owner/Tenant/Manager RLS policies (`007`), Storage PDF policies, sync conflict protection (no silent financial LWW), live 2-account RLS integration tests | All 10 RLS test scenarios verified against Supabase |
| **H** | **Gradual Migration & Rollout** | Property 1 migration review wizard (1 main meter, 3 second-floor flats, 3 submeters, 3 tenants), Properties 2–5 onboarding readiness | Pre/post migration count & paisa sum parity = 100% |
| **I** | **Final QA & Release** | Full Vitest, Security, Playwright E2E, Web/PWA, Capacitor Android (APK/AAB) & Tauri Windows (EXE/NSIS/MSI) verification | All tests green; release report published |
