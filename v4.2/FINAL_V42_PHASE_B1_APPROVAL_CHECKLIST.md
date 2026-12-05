# DPDC Bill Manager 2.0 — v4.2 Final Phase B1 Pre-Implementation Approval Checklist

Every item below must be verified **before** beginning Phase B1 implementation:

---

## 1. Secrets, Git & Environment Audit
- [x] **`.gitignore` & Secret Audit:** `.gitignore` excludes `.env`, `.env.local`, `*.local`, `*.jks`, `*.keystore`, `keystore.properties`, `android/local.properties`. No `service_role` key in `src/`.
- [ ] **Git Initialization (In `D:\All APK\DPDC` Only When Approved):** Commit clean 1.0 + Phase A baseline before Phase B edits.

## 2. Database, RLS & Trigger Compatibility Audit
- [x] **Existing Supabase Migrations Audited (`001`–`005`):** 25 tables, `trg_immutable_bill_results`, `trg_immutable_audit_logs`, `dpdc-attachments` & `dpdc-backups` storage policies inspected.
- [x] **v4.2 Security Specifications Complete:** `NULL`-safe `chk_saga_state_step_resume_valid` (`COALESCE(..., FALSE)` + `NOT VALID` -> `VALIDATE` swap), 4-stage email delivery semantics, generation-bound `identity_replacement_email_dispatches` + HMAC webhooks, `ACCESS EXCLUSIVE` lock-protected index validation/repair, and complete `private` schema & RLS dependency inventory (`v2.2`–`v4.2`).

## 3. Backup, Recovery & Regression Baseline
- [ ] **Clean DB Restore Rehearsal & PIM Passphrase Check.**
- [ ] **Pre-`006` Read-Only PIM Classification Report (`DUPLICATE_OR_CONFLICT == 0`, `AMBIGUOUS_LEGACY == 0`).**
- [ ] **Baseline Test Suite:** `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`.
- [ ] **Explicit Owner Approval:** Owner signs off on the `v4.3` final documentation package (`v4.3/FINAL_V43_*.md`, covering specification-only tests `T01`–`T330`, **0 executed**) and explicitly authorizes **Phase B1**. *(Canonical checklist: `v4.3/FINAL_V43_PHASE_B1_APPROVAL_CHECKLIST.md`.)*
