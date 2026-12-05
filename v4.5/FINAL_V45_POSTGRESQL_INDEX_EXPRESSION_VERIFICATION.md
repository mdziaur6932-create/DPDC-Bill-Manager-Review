# DPDC Bill Manager 2.0 — v4.5 PostgreSQL Index Expression Verification

**Document Version:** `4.5` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **SUPERSEDED IN PART BY `v4.6`:** The naive character-counting outer-parenthesis stripper in this document is rejected and superseded by `v4.6/FINAL_V46_POSTGRESQL_EXPRESSION_PARSER_AUDIT.md` (which handles quoted literals, escaped single quotes, and double-quoted identifiers, and separates structural `pg_catalog` proof from target-PostgreSQL `pg_get_expr()` verification).

---

## 1. Defect in v4.4 `btrim(..., '()')`

`btrim(str, '()')` strips **every** leading `(` and trailing `)` character without checking parenthesis balance! For `(a = 1) OR (b = 2)`, `btrim` produces `a = 1) OR (b = 2` (corrupted/unbalanced) and can cause false positives.

---

## 2. Safe Structural + Balanced-Paren Verification (**NOT EXECUTED**)

1. **Structural Catalog Checks (Preferred):**
   - `n.nspname = 'private'` AND `c.relname = 'uniq_active_identity_replacement'`
   - `i.indrelid = 'private.identity_replacement_sagas'::regclass`
   - `i.indisunique = TRUE`, `i.indisvalid = TRUE`, `i.indisready = TRUE`
   - `i.indnkeyatts = 1` AND `i.indnatts = 1` (zero extra `INCLUDE` columns)
   - `v_cols = ARRAY['old_auth_user_id']::TEXT[]` AND `attnotnull = TRUE`
2. **Safe Balanced-Outer-Parenthesis Stripper:**
   - Normalize whitespace (`regexp_replace(pg_get_expr(i.indpred, i.indrelid), '\s+', ' ', 'g')`), then strip outer `(...)` **only** while the opening `(` at index 1 matches the closing `)` at the final character (depth never hits 0 mid-string).
   - Compare against `state <> ALL (ARRAY['completed'::text, 'permanently_failed'::text])`.
3. **Mandatory Target-PG Gate:** Exact `pg_get_expr` deparse output on the target Supabase PostgreSQL version (15–17) **must** be verified in approved Phase B1. Zero `CREATE INDEX CONCURRENTLY` inside the migration TX.
