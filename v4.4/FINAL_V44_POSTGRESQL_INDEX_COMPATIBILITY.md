# DPDC Bill Manager 2.0 — v4.4 PostgreSQL Index Catalog Compatibility

**Document Version:** `4.4` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Auditing v4.3 Step-7 Postcondition Against PostgreSQL 15–17

| Catalog Detail | Compatibility & False-Positive / False-Negative Analysis |
| :--- | :--- |
| **`pg_get_expr` exact-text comparison** | **Risk of false negative** across PostgreSQL major versions (15 vs 16 vs 17) due to outer parenthesis or whitespace formatting differences. **Fix (`v4.5` Corrected):** Use balanced-outer-parenthesis stripping (never `btrim(..., '()')`; see `v4.5/FINAL_V45_POSTGRESQL_INDEX_EXPRESSION_VERIFICATION.md`) and verify exact deparse output on the target Supabase PG version in Phase B1. |
| **`int2vector` / `unnest(indkey)`** | Works in PG 15+, but `indnatts` includes `INCLUDE` (non-key) columns whereas `indnkeyatts` counts **key** columns only. **Fix:** Assert **both** `i.indnkeyatts = 1 AND i.indnatts = 1` (ensuring zero extra `INCLUDE` columns) and join `ord.attnum` where `ord.pos = 1` (`old_auth_user_id`). |
| **Schema / Name / Relation** | Check `n.nspname = 'private' AND c.relname = 'uniq_active_identity_replacement' AND i.indrelid = 'private.identity_replacement_sagas'::regclass`. Same-named index on another relation aborts fail-closed. |
| **No `CONCURRENTLY`** | `LOCK TABLE ... IN ACCESS EXCLUSIVE MODE` inside the migration TX prevents concurrent writes without `CREATE INDEX CONCURRENTLY`. |
