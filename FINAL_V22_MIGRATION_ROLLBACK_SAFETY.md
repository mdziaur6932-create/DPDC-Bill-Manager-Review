# DPDC Bill Manager 2.0 — Safe Migration Rollback & Recovery Specification (v2.2)

**Project Root:** `D:\All APK\DPDC`  
**Mode:** Documentation-Only Specification.

---

## 1. Dual Backup & Verification Gate

1. **Pre-Migration Backup (Mandatory):** Export `createFullBackup()` JSON + SHA-256 checksum (and PostgreSQL `pg_dump` / Supabase snapshot) **before** applying `006` or Dexie v2.
2. **Post-Migration Backup (Mandatory):** Immediately after `006` + backfill + integrity parity checks pass, take a second verified backup before opening the app to live writes.

---

## 2. Rollback Permitted vs Forward-Fix Mandatory Rules

| Scenario | Post-006 User Writes? | Permitted Action |
| :--- | :---: | :--- |
| **Staging / Dry-Run or Immediate Migration Failure** | **No** (zero new `floors`, `units`, `tenancies`, `bill_revisions`, `payments` created after `006`) | **Rollback Permitted:** Execute `006_rollback.sql` (drops only new `006` objects after asserting `0` rows exist in new tables) and restore pre-migration Dexie JSON backup. |
| **Production / Post-Migration Writes Exist** | **Yes** (new flats, tenancies, bills, revisions, or payments exist) | **Destructive Rollback FORBIDDEN:** Never run `DROP TABLE` on populated tables. Must apply a **Forward-Fix Migration** (`006b` / `007`) to preserve all financial and PIM data. |

---

## 3. Post-Migration & Recovery Verification

Every migration or recovery test must verify:
1. 100% `COUNT(*)` and `SUM(total_bill_paisa)` / `SUM(payments.amount_paisa)` parity.
2. Zero broken UUID/FK references across `properties`, `units`, `tenancies`, `meters`, `bill_results`, `payments`, and `personal_information`.
3. Valid JSON parsing of all `bill_results.snapshot_json` records.
4. Section 10 Regression Fixture untouched: `Person 1: ৳744.42`, `Person 2: ৳1,055.50`, `Person 3: ৳465.71`, `Total: ৳2,265.63`.

---

## 4. Extended Security Test Matrix Additions (`T18`–`T26`)

| ID | Test Case | Expected Outcome |
| :---: | :--- | :--- |
| **T18** | **Direct API Bypass of `must_change_password = TRUE`** | Direct REST `SELECT` on `bill_results`/`tenancies` with valid JWT returns 0 rows until password change completes. |
| **T19** | **Property-Scoped Suspension** | Suspending Tenant on Property 1 (`pm.status = 'suspended'`) blocks Property 1 while Property 2 access & login remain active. |
| **T20** | **Global Account Suspension** | Global suspension (`alias.status = 'suspended'` + Auth ban) blocks both User ID and Gmail login across all properties. |
| **T21** | **Owner/Tenant Multi-Role Isolation** | User who is Owner on Property 1 and Tenant on Property 2 cannot perform Owner writes on Property 2. |
| **T22** | **Invalid Payment Parent & Reversal-of-Reversal** | Reversing a `'reversal'` row or referencing a different `bill_result_id` fails DB trigger/constraint. |
| **T23** | **Concurrent Payment Correction** | Two simultaneous `record_payment_correction` calls on same payment: `FOR UPDATE` + `uniq_single_reversal_per_payment` allows 1 success, 1 rejection. |
| **T24** | **Private Schema Direct-Access Denial** | Direct PostgREST/SQL query on `private.tenant_login_aliases` from `anon` or `authenticated` fails with permission denied. |
| **T25** | **Historical Tenant Read-Only Enforcement** | Moved-out Tenant (`pm.status = 'historical'`) reads own old published bills/PDFs; `INSERT`/`UPDATE`/`DELETE` and next-tenant reads denied. |
| **T26** | **Rollback Guard After Post-Migration Writes** | `006_rollback.sql` aborts if any new `006` table contains live rows, enforcing forward-fix instead of data loss. |
