# DPDC Bill Manager 2.0 — v4.1 Final Phase B1 Pre-Implementation Approval Checklist

Every item below must be verified **before** beginning Phase B1 implementation:

---

## 1. Secrets, Git & Environment Audit
- [x] **`.gitignore` & Secret Audit:** `.gitignore` excludes `.env`, `.env.local`, `*.local`, `*.jks`, `*.keystore`, `keystore.properties`, `android/local.properties`. No `service_role` key in `src/`.
- [ ] **Git Initialization (In `D:\All APK\DPDC` Only When Approved):** Commit clean 1.0 + Phase A baseline before Phase B edits.

## 2. Database, RLS & Trigger Compatibility Audit
- [x] **Existing Supabase Migrations Audited (`001`–`005`):** 25 tables, `trg_immutable_bill_results`, `trg_immutable_audit_logs`, `dpdc-attachments` & `dpdc-backups` storage policies inspected.
- [x] **v4.1 Security Specifications Complete:** Authoritative email dispatch evidence (`provider_accepted`), canonical 5-value `recovery_required` `resume_state` set (`old_identity_lock_pending` .. `email_dispatch_pending`), verified `private` schema least-privilege RLS isolation, structural `pg_catalog` index validation, and complete 15-state `chk_saga_state_step_resume_valid` `CHECK` constraint audited (`v2.2`–`v4.1`).

## 3. Backup, Recovery & Regression Baseline
- [ ] **Clean DB Restore Rehearsal & PIM Passphrase Check.**
- [ ] **Pre-`006` Read-Only PIM Classification Report (`DUPLICATE_OR_CONFLICT == 0`, `AMBIGUOUS_LEGACY == 0`).**
- [ ] **Baseline Test Suite:** `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`.
- [ ] **Explicit Owner Approval:** Owner signs off on the `v4.2` final documentation package (`v4.2/FINAL_V42_*.md`, covering specification-only tests `T01`–`T312`, **0 executed**) and explicitly authorizes **Phase B1**. *(Canonical checklist: `v4.2/FINAL_V42_PHASE_B1_APPROVAL_CHECKLIST.md`.)*
