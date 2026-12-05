# DPDC Bill Manager 2.0 — v4.6 PostgreSQL Expression Parser Audit

**Document Version:** `4.6` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Why Naive Character-Counting Fails on SQL Expressions

A naive paren-depth character counter breaks on:
- Parentheses inside single-quoted string literals (e.g., `'completed)'`),
- Escaped single quotes (`'it''s ('`),
- Double-quoted identifiers (`"col)"`), and
- Nested parentheses (`((a = 1) AND (b = 2))`).

**v4.6 Rule:** Never use a naive character-counting parser as proof of SQL expression equivalence.

---

## 2. Structural `pg_catalog` Proof vs Target-PG Deparse Gate

| Property | How Verified | Requires Target-PG Deparse Test? |
| :--- | :--- | :---: |
| Target schema, index name, relation (`indrelid`), `indisunique`, `indisvalid`, `indisready`, `indnkeyatts = 1`, `indnatts = 1`, key column `old_auth_user_id`, `attnotnull = TRUE` | **100% Structurally Verified via `pg_catalog`** (`pg_class`, `pg_namespace`, `pg_index`, `pg_attribute`) | **No** |
| Partial predicate (`indpred` `pg_node_tree`) | Quote-aware lexer (skipping `'...'` with `''` escapes and `"..."` with `""` escapes) before stripping redundant outer parens **OR** exact `pg_get_expr` match on target PG 15–17 | **Yes (Target Supabase PG version verification in Phase B1)** |
