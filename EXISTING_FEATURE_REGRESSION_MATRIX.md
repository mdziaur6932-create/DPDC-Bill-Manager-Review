# DPDC Bill Manager 2.0 — Existing Feature Regression Matrix

All 1.0 capabilities must continue working without regression during Phases B–I.

| # | Existing Feature / Module | Source / Test Anchor | Preservation Requirement in 2.0 |
| :---: | :--- | :--- | :--- |
| 1 | **Calculation Engine & LRM Rounding** | `src/modules/calculations/engine.ts`, `lrm.ts`, `tariff.ts`, `tests/unit/calculation_engine.test.ts` | Zero formula changes; Section 10 fixture MUST produce `৳744.42 / ৳1,055.50 / ৳465.71 = ৳2,265.63`. |
| 2 | **Properties, Main Meters & Unlimited Submeters** | `PropertiesPage.tsx`, `MetersPage.tsx`, `tests/integration/phase4_meters.test.ts` | Support 50+ submeters, meter replacement history, and backward-compatible `unit_id` optional linking. |
| 3 | **Residents & Historical Assignments** | `ResidentsPage.tsx`, `submeter_assignments` | Existing resident records preserved and safely mapped to `tenancies`. |
| 4 | **Readings, Recharges, Tariffs & Charges** | `ReadingsPage.tsx`, `RechargesPage.tsx`, `TariffsPage.tsx`, `ChargesPage.tsx` | All duplicate token/reference guards, gap/overlap tariff guards, and emergency credit anti-double-counting preserved. |
| 5 | **Finalized Snapshot Immutability** | `billingService.ts`, `trg_immutable_bill_results` | Locked bills cannot be mutated; post-publish changes use additive `bill_revisions`. |
| 6 | **Reports & Exports (PDF/Excel/CSV)** | `ReportsPage.tsx`, `excelExport.ts`, `pdfExport.ts`, `phase9_reports.test.ts` | Preserve all 10 report tabs, Bangla PDF font, and add Property Selector scope. |
| 7 | **Personal Information Manager (PIM)** | `src/modules/personal-information/*`, `phase7_pim.test.ts` | Owner-only private vault preserved with attachments (SHA-256), versions, recycle bin, and AES-GCM encrypted backup. |
| 8 | **Offline Sync, Full Backup & Audit Logs** | `syncEngine.ts`, `fullBackupService.ts`, `AuditLogsPage.tsx`, `phase10_sync.test.ts` | Durable queue, backoff, conflict resolution, and immutable `audit_logs` preserved and extended with `property_id` & `actor_role`. |
| 9 | **Bilingual UI (EN/BN) & Accessibility** | `en.ts`, `bn.ts`, `ui.tsx`, `ui_refinement_phase1.test.tsx` | Maintain 100% EN/BN key parity and ARIA Modal/Alert/FormField/Toast standards. |
| 10 | **Cross-Platform Packaging** | `vite.config.ts`, `capacitor.config.ts`, `src-tauri/tauri.conf.json` | Web/PWA, Android APK/AAB, and Windows Tauri EXE/NSIS/MSI remain buildable from single codebase. |
