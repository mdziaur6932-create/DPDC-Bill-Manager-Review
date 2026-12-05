# DPDC Bill Manager 2.0 — v4.1 Structural PostgreSQL Index Validation Spec

**Document Version:** `4.1` *(Extended with 8-step `ACCESS EXCLUSIVE` lock & post-create catalog verification order in authoritative `v4.2/FINAL_V42_INDEX_MIGRATION_CONCURRENCY_SPEC.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Defects Corrected from v4.0

v4.0 relied on `ILIKE` substring matching (`v_def NOT ILIKE '%(old_auth_user_id)%'`) and did not verify `indrelid`, `indnatts`, exact `pg_attribute` column order, or `old_auth_user_id NOT NULL`.

---

## 2. Structural `pg_catalog` Validation & Fail-Closed Repair (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Planned for Phase B1)
DO $$
DECLARE
  v_target_tbl REGCLASS := 'private.identity_replacement_sagas'::regclass;
  v_idx RECORD;
  v_col_names TEXT[];
  v_pred TEXT;
  v_dup_count INTEGER;
  v_att_notnull BOOLEAN;
BEGIN
  -- 1. Verify old_auth_user_id is NOT NULL (preventing NULL bypass of unique index)
  SELECT a.attnotnull INTO v_att_notnull
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = v_target_tbl AND a.attname = 'old_auth_user_id' AND NOT a.attisdropped;
  IF v_att_notnull IS NOT TRUE THEN
    RAISE EXCEPTION 'Fail-closed: private.identity_replacement_sagas.old_auth_user_id must be NOT NULL';
  END IF;

  -- 2. Inspect existing index relation by exact namespace + relname
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indkey,
         pg_catalog.pg_get_expr(i.indpred, i.indrelid) AS pred_expr
  INTO v_idx
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_index i ON i.indexrelid = c.oid
  WHERE n.nspname = 'private'
    AND c.relname = 'uniq_active_identity_replacement'
    AND c.relkind = 'i';

  IF FOUND THEN
    -- Refuse to touch an unrelated index on a different table!
    IF v_idx.indrelid <> v_target_tbl THEN
      RAISE EXCEPTION 'Fail-closed: index uniq_active_identity_replacement belongs to unexpected relation %', v_idx.indrelid::regclass;
    END IF;

    -- Resolve exact ordered indexed column names via pg_attribute
    SELECT pg_catalog.array_agg(a.attname ORDER BY ord.pos) INTO v_col_names
    FROM pg_catalog.unnest(v_idx.indkey) WITH ORDINALITY AS ord(attnum, pos)
    JOIN pg_catalog.pg_attribute a ON a.attrelid = v_idx.indrelid AND a.attnum = ord.attnum;

    v_pred := COALESCE(v_idx.pred_expr, '');

    IF v_idx.indisunique IS NOT TRUE
       OR v_idx.indisvalid IS NOT TRUE
       OR v_idx.indisready IS NOT TRUE
       OR v_idx.indnatts <> 1
       OR v_col_names <> ARRAY['old_auth_user_id']::TEXT[]
       OR v_pred <> '(state <> ALL (ARRAY[''completed''::text, ''permanently_failed''::text]))'
    THEN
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
