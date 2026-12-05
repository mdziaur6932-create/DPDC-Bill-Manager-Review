# DPDC Bill Manager 2.0 — v4.2 Index Migration Concurrency Safety Spec

**Document Version:** `4.2` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Exact 8-Step Lock-Protected Execution Order (**NOT EXECUTED**)

All 8 steps execute inside a **single PostgreSQL migration transaction** (standard `DROP INDEX` / `CREATE UNIQUE INDEX`, **not** `CONCURRENTLY`, because `CONCURRENTLY` cannot run inside a transaction block and would allow concurrent `INSERT`/`UPDATE` between duplicate-check and index creation):

1. **Acquire Table & Advisory Lock:** `LOCK TABLE private.identity_replacement_sagas IN ACCESS EXCLUSIVE MODE;` (blocks all concurrent `INSERT`/`UPDATE`/`DELETE` on `private.identity_replacement_sagas` for the duration of the DDL check/repair).
2. **Inspect Existing Index:** Query `pg_catalog.pg_class`, `pg_namespace`, `pg_index` for `private.uniq_active_identity_replacement`.
3. **Validate Target Table & Column:** Assert `old_auth_user_id` has `attnotnull = TRUE`; if an index exists with that name on a **different** `indrelid`, `RAISE EXCEPTION` (never drop an unrelated index).
4. **Check Duplicate Active Saga Rows:** `SELECT old_auth_user_id ... WHERE state NOT IN ('completed','permanently_failed') GROUP BY old_auth_user_id HAVING count(*) > 1;` — if `> 0`, **abort (`RAISE EXCEPTION`)**.
5. **Repair Invalid/Mismatched Index:** If `indisunique`, `indisvalid`, `indisready`, `indnatts = 1`, `pg_attribute.attname = 'old_auth_user_id'`, or `pg_get_expr(indpred, indrelid)` mismatches, `DROP INDEX private.uniq_active_identity_replacement;`.
6. **Create Final Partial Unique Index:** `CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_identity_replacement ON private.identity_replacement_sagas(old_auth_user_id) WHERE state NOT IN ('completed', 'permanently_failed');`
7. **Post-Create Catalog Verification:** Re-query `pg_catalog.pg_index` and assert `indisunique = TRUE AND indisvalid = TRUE AND indisready = TRUE AND indnatts = 1` before commit; else `RAISE EXCEPTION`.
8. **Commit Migration:** Releases `ACCESS EXCLUSIVE` lock atomically with the verified index live.
