# Phase C4 Expiry Boundary Review Package Manifest

**Prepared At:** `2026-12-08T10:55:25+06:00`  
**Review Repository:** `https://github.com/mdziaur6932-create/DPDC-Bill-Manager-Review` (`main`)  
**Previous Commit:** `4439b3683f8affcb0b76854b079db2b8baa53dce`  
**Source Project Root:** `D:\All APK\DPDC`  
**Purpose:** Independent review of the expiry-boundary consistency fix in Migration `012` (`<= v_now` in `finalize_tenant_login_attempt()`, `> v_now` in `reserve_tenant_login_attempt()`).

---

## Published Files Inventory

| # | Category | Original Local Path (`D:\All APK\DPDC\...`) | GitHub Destination Path (`phase-c4-expiry-boundary-review/...`) |
|---|---|---|---|
| 1 | Report | `docs/upgrade-reports/PHASE_C4_EXPIRY_BOUNDARY_REMEDIATION_REPORT.md` | `phase-c4-expiry-boundary-review/docs/upgrade-reports/PHASE_C4_EXPIRY_BOUNDARY_REMEDIATION_REPORT.md` |
| 2 | SQL Migration | `supabase/migrations/20261208000003_012_phase_c4_lock_wait_clock_timestamp.sql` | `phase-c4-expiry-boundary-review/supabase/migrations/20261208000003_012_phase_c4_lock_wait_clock_timestamp.sql` |
| 3 | Test | `tests/unit/phase_c4_remediation.test.ts` | `phase-c4-expiry-boundary-review/tests/unit/phase_c4_remediation.test.ts` |
| 4 | Manifest | *(created in package)* | `phase-c4-expiry-boundary-review/REVIEW_PACKAGE_MANIFEST.md` |
