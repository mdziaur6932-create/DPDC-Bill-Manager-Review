# DPDC Bill Manager 2.0 — v4.5 Final Phase B1 Pre-Implementation Approval Checklist

Every item below must be verified **before** beginning Phase B1 implementation:

---

## 1. Secrets, Git & Environment Audit
- [x] **`.gitignore` & Secret Audit:** `.gitignore` excludes `.env`, `.env.local`, `*.local`, `*.jks`, `*.keystore`, `keystore.properties`, `android/local.properties`. No `service_role` key in `src/`.
- [ ] **Git Initialization (In `D:\All APK\DPDC` Only When Approved):** Commit clean 1.0 + Phase A baseline before Phase B edits.

## 2. Database, RLS & Trigger Compatibility Audit
- [x] **Existing Supabase Migrations Audited (`001`–`005`):** All 25 tables, 27 table policies, 4 storage policies, 3 functions, and 2 triggers individually enumerated in `v4.3/FINAL_V43_PRIVATE_SCHEMA_EVIDENCE_INVENTORY.md`.
- [x] **v4.5 Security Specifications Complete:** `lease_token` + `lease_generation` + `max_processing_deadline` webhook lease fencing, exact DB-only vs external outbox/inbox guarantees, Deno Web Crypto `crypto.subtle.verify()` HMAC contract, and balanced-outer-paren PostgreSQL index verification (`v2.2`–`v4.5`).

## 3. Backup, Recovery & Regression Baseline
- [ ] **Clean DB Restore Rehearsal & PIM Passphrase Check.**
- [ ] **Pre-`006` Read-Only PIM Classification Report (`DUPLICATE_OR_CONFLICT == 0`, `AMBIGUOUS_LEGACY == 0`).**
- [ ] **Baseline Test Suite:** `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`.
- [ ] **Explicit Owner Approval:** Owner signs off on the `v4.6` final documentation package (`v4.6/FINAL_V46_*.md`, covering specification-only tests `T01`–`T384`, **0 executed**; canonical checklist: `v4.6/FINAL_V46_PHASE_B1_APPROVAL_CHECKLIST.md`) and explicitly authorizes **Phase B1**.
