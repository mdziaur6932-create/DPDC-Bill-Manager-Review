# DPDC Bill Manager 2.0 — v4.3 Index Post-Create Verification & Lock Spec

**Document Version:** `4.3` *(Extended with `indnkeyatts = 1 AND indnatts = 1` & normalized `pg_get_expr` compatibility in authoritative `v4.4/FINAL_V44_POSTGRESQL_INDEX_COMPATIBILITY.md` — **SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Lock Strategy & Timeout Safety

- **Why Advisory Lock Is NOT Required:** Inside a single PostgreSQL migration transaction, `LOCK TABLE private.identity_replacement_sagas IN ACCESS EXCLUSIVE MODE;` blocks **all** concurrent reads and writes (`INSERT`, `UPDATE`, `DELETE`, `SELECT`) on `private.identity_replacement_sagas` from duplicate detection through index creation and commit. No `pg_advisory_xact_lock` is needed (removing prior references).
- **No `CONCURRENTLY`:** `CREATE INDEX CONCURRENTLY` is **never** used inside the transaction.
- **Timeouts & Retry:** Set `SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '30s';`. On lock timeout or error, the transaction rolls back cleanly with zero partial DDL and is safely retryable.

---

## 2. Exact Step-7 Post-Create Catalog Verification (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Step 7 inside the same ACCESS EXCLUSIVE migration TX)
DO $$
DECLARE
  v_target_tbl REGCLASS := 'private.identity_replacement_sagas'::regclass;
  v_post RECORD;
  v_cols TEXT[];
  v_pred TEXT;
BEGIN
  SELECT i.indexrelid, i.indrelid, i.indisunique, i.indisvalid, i.indisready,
         i.indnatts, i.indkey,
         pg_catalog.pg_get_expr(i.indpred, i.indrelid) AS pred_expr
  INTO v_post
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_index i ON i.indexrelid = c.oid
  WHERE n.nspname = 'private'
    AND c.relname = 'uniq_active_identity_replacement'
    AND c.relkind = 'i';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Postcondition failed: private.uniq_active_identity_replacement missing';
  END IF;

  SELECT pg_catalog.array_agg(a.attname ORDER BY ord.pos) INTO v_cols
  FROM pg_catalog.unnest(v_post.indkey) WITH ORDINALITY AS ord(attnum, pos)
  JOIN pg_catalog.pg_attribute a ON a.attrelid = v_post.indrelid AND a.attnum = ord.attnum;

  v_pred := COALESCE(v_post.pred_expr, '');

  IF v_post.indrelid <> v_target_tbl
     OR v_post.indisunique IS NOT TRUE
     OR v_post.indisvalid IS NOT TRUE
     OR v_post.indisready IS NOT TRUE
     OR v_post.indnatts <> 1
     OR v_cols <> ARRAY['old_auth_user_id']::TEXT[]
     OR v_pred <> '(state <> ALL (ARRAY[''completed''::text, ''permanently_failed''::text]))'
  THEN
    RAISE EXCEPTION 'Postcondition failed: unexpected catalog definition for uniq_active_identity_replacement';
  END IF;
END $$;
```
