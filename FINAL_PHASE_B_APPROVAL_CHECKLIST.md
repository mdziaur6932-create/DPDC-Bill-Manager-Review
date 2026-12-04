# DPDC Bill Manager 2.0 — Final Phase B Pre-Implementation Approval Checklist

Every item below must be verified **before** beginning Phase B1 implementation:

---

## 1. Secrets, Git & Environment Audit
- [x] **`.gitignore` & Secret Audit (Verified 2026-12-04):** `.gitignore` excludes `.env`, `.env.local`, `*.local`, `*.jks`, `*.keystore`, `keystore.properties`, `android/local.properties`. No `service_role` key exists in `src/` or bundle configs.
- [ ] **Git Initialization:** Initialize Git in `D:\All APK\DPDC` and commit the clean 1.0 + Phase A baseline before Phase B edits.

## 2. Database, RLS & Trigger Compatibility Audit
- [x] **Existing Supabase Migrations Audited (`001`–`005`):** 25 tables, `trg_immutable_bill_results`, `trg_immutable_audit_logs`, `dpdc-attachments` & `dpdc-backups` storage policies inspected.
- [x] **SQL/TS Drift Identified:** `sync_metadata` `CHECK` constraints in `001` omit `'restore'`, `'permanent_delete'`, `'failed'` — scheduled for Phase B1 (`006`).
- [x] **Trigger & FK Compatibility:** `001` parent `ON DELETE CASCADE` on finalized financials identified — scheduled for `ON DELETE RESTRICT` upgrade in Phase B1 (`006`).

## 3. Backup, Recovery & Regression Baseline
- [ ] **Clean DB Restore Rehearsal:** Rehearse `createFullBackup()` JSON export & clean IndexedDB restore before running Dexie v2 migration.
- [ ] **Encryption Key Recovery Check:** Confirm Owner has offline copy of any PIM AES-256-GCM passphrase.
- [ ] **Baseline Test Suite & Local-Only Owner Mode Regression:**
  - `npm run typecheck` — 0 errors
  - `npm run test` — all local/mocked Vitest tests pass (including Section 10 fixture: `Person 1: ৳744.42`, `Person 2: ৳1,055.50`, `Person 3: ৳465.71`, `Total: ৳2,265.63`)
  - `npm run build` — 0 errors
  - `npm run test:e2e` — Playwright E2E passes
- [ ] **Explicit Owner Approval:** Owner signs off on the `v2.2` final documentation package (`FINAL_PHASE_A_REVIEW_REPORT.md`, `FINAL_V22_SECURITY_CORRECTIONS_REPORT.md`, `FINAL_V22_SQL_VALIDITY_AND_PRIVILEGE_AUDIT.md`, `FINAL_V22_TENANT_ACCESS_AND_SESSION_ENFORCEMENT.md`, `FINAL_V22_MIGRATION_ROLLBACK_SAFETY.md`) and explicitly authorizes **Phase B1**.
