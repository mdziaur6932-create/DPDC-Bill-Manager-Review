# DPDC Bill Manager 2.0 — v4.0 PostgreSQL Partial Unique Index Validation Spec

**Document Version:** `4.0` *(Superseded on substring checks by structural `pg_catalog` / `pg_attribute` / `indrelid` / `NOT NULL` validation in `v4.1/FINAL_V41_POSTGRESQL_INDEX_VALIDATION_SPEC.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Why `CREATE UNIQUE INDEX IF NOT EXISTS` Is Insufficient

If an index named `uniq_active_identity_replacement` already exists with a wrong column, missing `UNIQUE`, wrong `WHERE` predicate, or `indisvalid = FALSE` / `indisready = FALSE`, `CREATE UNIQUE INDEX IF NOT EXISTS` silently succeeds without fixing it!

---

## 2. `pg_catalog` Inspection & Fail-Closed Repair Specification (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Planned for Phase B1)
DO $$
DECLARE
  v_idx RECORD;
  v_dup_count INTEGER;
  v_pred TEXT;
  v_def TEXT;
BEGIN
  SELECT i.indexrelid, i.indisunique, i.indisvalid, i.indisready,
         pg_catalog.pg_get_indexdef(i.indexrelid) AS index_def,
         pg_catalog.pg_get_expr(i.indpred, i.indrelid) AS pred_expr
  INTO v_idx
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_index i ON i.indexrelid = c.oid
  WHERE n.nspname = 'private'
    AND c.relname = 'uniq_active_identity_replacement'
    AND c.relkind = 'i';

  IF FOUND THEN
    v_pred := COALESCE(v_idx.pred_expr, '');
    v_def := COALESCE(v_idx.index_def, '');
    IF v_idx.indisunique IS NOT TRUE
       OR v_idx.indisvalid IS NOT TRUE
       OR v_idx.indisready IS NOT TRUE
       OR v_def NOT ILIKE '%(old_auth_user_id)%'
       OR v_pred NOT ILIKE '%completed%'
       OR v_pred NOT ILIKE '%permanently_failed%'
    THEN
      -- Check for duplicate active rows BEFORE attempting repair
      SELECT pg_catalog.count(*) INTO v_dup_count
      FROM (
        SELECT old_auth_user_id
        FROM private.identity_replacement_sagas
        WHERE state NOT IN ('completed', 'permanently_failed')
        GROUP BY old_auth_user_id
        HAVING pg_catalog.count(*) > 1
      ) d;

      IF v_dup_count > 0 THEN
        RAISE EXCEPTION 'Fail-closed: % duplicate active saga group(s) block index repair', v_dup_count;
      END IF;

      DROP INDEX private.uniq_active_identity_replacement;
    END IF;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_identity_replacement
  ON private.identity_replacement_sagas(old_auth_user_id)
  WHERE state NOT IN ('completed', 'permanently_failed');
```
