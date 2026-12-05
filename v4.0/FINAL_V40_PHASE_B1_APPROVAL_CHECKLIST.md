# DPDC Bill Manager 2.0 — v4.0 Final Phase B1 Pre-Implementation Approval Checklist

Every item below must be verified **before** beginning Phase B1 implementation:

---

## 1. Secrets, Git & Environment Audit
- [x] **`.gitignore` & Secret Audit:** `.gitignore` excludes `.env`, `.env.local`, `*.local`, `*.jks`, `*.keystore`, `keystore.properties`, `android/local.properties`. No `service_role` key in `src/`.
- [ ] **Git Initialization (In `D:\All APK\DPDC` Only When Approved):** Commit clean 1.0 + Phase A baseline before Phase B edits.

## 2. Database, RLS & Trigger Compatibility Audit
- [x] **Existing Supabase Migrations Audited (`001`–`005`):** 25 tables, `trg_immutable_bill_results`, `trg_immutable_audit_logs`, `dpdc-attachments` & `dpdc-backups` storage policies inspected.
- [x] **SQL/TS Drift & FK Protection Identified:** Scheduled for Phase B1 (`006`).
- [x] **v4.0 Security Specifications Complete:** Evidence-based Saga migration, non-downgrading TX 2 CAS, scoped `private` privileges + `ALTER DEFAULT PRIVILEGES`, `pg_catalog` index validation, exact `resume_state` invariants, and Identity Replacement Saga audited (`v2.2`–`v4.0`).

## 3. Backup, Recovery & Regression Baseline
- [ ] **Clean DB Restore Rehearsal:** Rehearse `createFullBackup()` JSON export & clean IndexedDB restore before Dexie v2 migration.
- [ ] **Encryption Key Recovery Check:** Confirm Owner has offline copy of any PIM AES-256-GCM passphrase.
- [ ] **Pre-`006` Read-Only PIM Classification Report:** Verify `DUPLICATE_OR_CONFLICT == 0` and `AMBIGUOUS_LEGACY == 0`.
- [ ] **Baseline Test Suite:** `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`.
- [ ] **Explicit Owner Approval:** Owner signs off on the `v4.1` final documentation package (`v4.1/FINAL_V41_*.md` & `v4.0/FINAL_V40_*.md`, covering specification-only tests `T01`–`T292`, **0 executed**) and explicitly authorizes **Phase B1**. *(Canonical checklist: `v4.1/FINAL_V41_PHASE_B1_APPROVAL_CHECKLIST.md`.)*
