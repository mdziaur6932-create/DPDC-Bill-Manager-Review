# DPDC Bill Manager — v4.7 Phase B1 Approval Checklist

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**)  
**Phase B1 Status:** **NOT APPROVED**  
**Required Parent Commit (`v4.6`):** `04513236281b6c0bbaf483732df56b5a6980ef69`

---

## 1. Pre-Implementation Gate Checklist

Phase B1 (application code / SQL migration implementation in `D:\All APK\DPDC`) **MUST NOT** begin until every item below is satisfied and explicitly signed off by the Owner:

- [ ] **Valid PostgreSQL `LEAST(...)` & `clock_timestamp()` Policy:** All lease SQL uses unqualified `LEAST(...)` (never `pg_catalog.least(...)`) and single-captured `pg_catalog.clock_timestamp()` (never `now()` / `transaction_timestamp()`) per `v4.7/FINAL_V47_POSTGRESQL_LEAST_SYNTAX_CORRECTION.md` and `v4.7/FINAL_V47_CLOCK_TIMESTAMP_AND_LEASE_SEMANTICS.md`.
- [ ] **8-Condition Completion CAS & Row-Locking Rollback:** All webhook workers implement the mandatory 8-Condition Completion CAS inside TX B with full rollback on `ROW_COUNT <> 1` per `v4.7/FINAL_V47_EIGHT_CONDITION_COMPLETION_CAS.md` and `v4.7/FINAL_V47_CONCURRENCY_AND_ROW_LOCKING_AUDIT.md`.
- [ ] **PostgreSQL Index Verification (`LG-01`):** Quote-aware normalization + target-PostgreSQL `pg_get_expr()` verification per `v4.6/FINAL_V46_POSTGRESQL_EXPRESSION_PARSER_AUDIT.md`.
- [ ] **Deno WebCrypto Live Verification (`LG-03`):** Verified live on target Supabase Edge Runtime per `v4.6/FINAL_V46_DENO_WEBCRYPTO_COMPATIBILITY.md`.
- [ ] **Staging Execution of Security Test Matrix:** All `402` specification-only tests (`T01`–`T402`, currently **0 executed**) implemented and passing in isolated staging.
- [ ] **Explicit Owner Approval:** Owner signs off on the `v4.7` final documentation package (`v4.7/FINAL_V47_*.md`, covering specification-only tests `T01`–`T402`, **0 executed**) and explicitly authorizes **Phase B1**.

---

## 2. Current Disposition

- **Phase B1:** **NOT APPROVED**
- **Main Application (`D:\All APK\DPDC`):** Untouched (no code edits, no migrations, no Git initialization).
- **Tests Executed:** `0 / 402` (`SPECIFICATION-ONLY — NOT EXECUTED`).
