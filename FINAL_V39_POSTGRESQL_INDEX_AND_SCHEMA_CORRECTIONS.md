# DPDC Bill Manager 2.0 — v3.9 PostgreSQL Partial Unique Index & Schema Corrections

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` *(Extended by authoritative `v4.0/FINAL_V40_POSTGRESQL_INDEX_VALIDATION_SPEC.md` adding `pg_catalog` definition/predicate/validity inspection & fail-closed duplicate check — **SQL NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Defect Found in v3.8 (`FINAL_V38_CANONICAL_SAGA_STATE_MACHINE.md`)

v3.8 wrote an invalid inline PostgreSQL table-constraint shorthand:
`UNIQUE (old_auth_user_id) WHERE state NOT IN ('completed', 'permanently_failed')`

PostgreSQL **does not support `WHERE` predicates inside inline `UNIQUE (...)` table constraints**. A partial uniqueness rule must be declared as a standalone `CREATE UNIQUE INDEX ... WHERE ...` statement.

---

## 2. Canonical Standalone Partial Unique Index (**NOT EXECUTED**)

```sql
-- SPECIFICATION-ONLY — NOT EXECUTED (Planned for Phase B1)
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_identity_replacement
  ON private.identity_replacement_sagas(old_auth_user_id)
  WHERE state NOT IN ('completed', 'permanently_failed');
```

- **Canonical Index Name:** `uniq_active_identity_replacement` (consistent across v3.6–v3.9).
- **Why Partial Unique Index Is Required:** Enforces at the PostgreSQL engine level that at most **one** non-terminal Identity Replacement Saga can exist per `old_auth_user_id` at any instant (preventing concurrent Owners from launching parallel replacement sagas), while allowing unlimited historical terminal (`completed`, `permanently_failed`) rows for auditability.
- **Terminal-State & Replacement Escalation:** Once a saga reaches `completed` (replacing `auth_user_id_0` -> `auth_user_id_1`), if `auth_user_id_1` later requires replacement, the new saga sets `old_auth_user_id = auth_user_id_1` (allowed because `auth_user_id_1` has no active saga, and `auth_user_id_0`'s earlier saga is terminal). **`auth_user_id_0` remains permanently revoked (`is_permanently_revoked = TRUE`, banned in GoTrue) forever.**
