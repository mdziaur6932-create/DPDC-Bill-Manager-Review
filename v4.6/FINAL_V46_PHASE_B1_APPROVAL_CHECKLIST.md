# DPDC Bill Manager — v4.6 Phase B1 Approval Checklist

**Document Version:** `4.6` (**SPECIFICATION-ONLY — NOT EXECUTED**)  
**Phase B1 Status:** **NOT APPROVED**  
**Required Parent Commit:** `535b46b3dcf2f7beb7eff5cb58fcc1bea2ee8367` (`v4.5`)

---

## 1. Pre-Implementation Gate Checklist

Phase B1 (application code / SQL migration implementation in `D:\All APK\DPDC`) **MUST NOT** begin until every item below is satisfied and explicitly signed off by the Owner:

- [ ] **Lease Deadline Enforcement:** All webhook workers implement bounded renewal (`pg_catalog.least(pg_catalog.now() + INTERVAL '30 seconds', max_processing_deadline)`) and 7-predicate completion CAS (`pg_catalog.now() <= max_processing_deadline`) per `v4.6/FINAL_V46_LEASE_DEADLINE_AND_FENCING_CORRECTIONS.md`.
- [ ] **TX B Atomicity & Crash-Recovery Boundaries:** Domain mutations and completion CAS execute in a single TX B with full rollback on CAS failure, and non-idempotent external calls without reconciliation halt for manual reconciliation per `v4.6/FINAL_V46_TRANSACTION_ATOMICITY_AND_CRASH_RECOVERY.md`.
- [ ] **PostgreSQL Index Verification:** Naive char-counting paren stripper is removed; verification uses structural `pg_catalog` checks plus target-PostgreSQL `pg_get_expr()` / SQL-aware normalization per `v4.6/FINAL_V46_POSTGRESQL_EXPRESSION_PARSER_AUDIT.md`.
- [ ] **Deno WebCrypto Live Verification (`LG-03`):** Webhook signature verification (`Uint8Array` raw body, strict decoding, `-300s`/`+60s` window, bounded `PREVIOUS_SECRET_EXPIRES_AT`) is verified live on target Supabase Edge Runtime per `v4.6/FINAL_V46_DENO_WEBCRYPTO_COMPATIBILITY.md`.
- [ ] **Staging Execution of Security Test Matrix:** All `384` specification-only tests (`T01`–`T384`, currently **0 executed**) are implemented and executed with passing results in an isolated staging environment.
- [ ] **Explicit Owner Approval:** Owner signs off on the `v4.7` final documentation package (`v4.7/FINAL_V47_*.md`, covering specification-only tests `T01`–`T402`, **0 executed**; canonical checklist: `v4.7/FINAL_V47_PHASE_B1_APPROVAL_CHECKLIST.md`) and explicitly authorizes **Phase B1**.

---

## 2. Current Disposition

- **Phase B1:** **NOT APPROVED**
- **Main Application (`D:\All APK\DPDC`):** Untouched (no code edits, no migrations, no Git initialization).
- **Tests Executed:** `0 / 384` (`SPECIFICATION-ONLY — NOT EXECUTED`).
