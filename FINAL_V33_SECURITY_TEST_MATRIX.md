# DPDC Bill Manager 2.0 — v3.3 Security Test Matrix (`T150`–`T163`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.3` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **Status Notice:** Every test case `T150`–`T163` below is **SPECIFICATION-ONLY — NOT EXECUTED**.

---

## v3.3 Security Test Cases (`T150`–`T163`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T150** | Late Auth Overwrite | Delayed Worker A Auth request arrives *after* 120s and *after* Worker B recovery | Documented provider limitation: GoTrue last-write-wins overwrites password; `must_change_password = TRUE` keeps business data blocked; Tenant login fails harmlessly and Owner re-runs recovery. |
| **T151** | Recovery Policy | Recovery runs while Worker A's remote GoTrue termination cannot be established | Policy does not claim remote quiescence; proceeds only via explicit Owner-authorized `recover-credential-rotation` with residual risk disclosed. |
| **T152** | Time-Only Unblock | Background timer or worker attempts to clear `rotation_pending = FALSE` based solely on elapsed time (e.g., > 120s) | **REJECTED** — `rotation_pending` remains `TRUE` until explicit recovery commits `completed`. |
| **T153** | Persistent `rotation_pending` | Account in `auth_result_unknown` / `recovery_required` checked after 1 hour with no recovery | `rotation_pending` stays `TRUE`; `is_current_session_valid()` returns `FALSE` for all REST & Storage calls. |
| **T154** | SQL Syntax Validation | Parse governance DDL (`set_auth_policy_max_age`) in PostgreSQL 15+ under `SET search_path = ''` | Valid syntax using unqualified `COALESCE(...)`, `CURRENT_USER`, `SESSION_USER` and qualified `pg_catalog.now()`, `auth.role()`. |
| **T155** | Caller Identity Check | `authenticated` client calls `set_auth_policy_max_age` or `verify_auth_policy_sync` | Denied by `REVOKE ALL` and `COALESCE(auth.role(), '') <> 'service_role'` guard. |
| **T156** | PIM Precedence (Owner+Tenant) | User owns Property A and is Tenant on Property B | Assigned Priority 3 `VALID_LEGACY_OWNER` (eligible for own `owner_memberships`); Property B remains Tenant-scoped only. |
| **T157** | PIM Precedence (Owner+Manager) | User owns Property A and is Manager on Property B | Assigned Priority 3 `VALID_LEGACY_OWNER`; Property B remains Manager-scoped only. |
| **T158** | PIM Precedence (Tenant+Manager) | User has zero owned properties, both Tenant and Manager signals | Assigned Priority 4 `TENANT_AND_MANAGER` -> **EXCLUDED** (never promoted to Owner). |
| **T159** | PIM Precedence (Suspended Owner) | User marked suspended prior to migration | Assigned Priority 2 `SUSPENDED_OWNER` -> **EXCLUDED** from `'active'` backfill. |
| **T160** | PIM Precedence (Duplicate/Conflict) | Duplicate `owner_memberships` or `properties.owner_id` mismatch | Assigned Priority 1 `DUPLICATE_OR_CONFLICT` -> `006` **FAILS SAFELY (`RAISE EXCEPTION`)**. |
| **T161** | PIM Precedence (PIM No Property) | User has 1.0 PIM/attachment data but zero owned properties | Assigned Priority 7 `PIM_WITHOUT_OWNED_PROPERTY` -> **EXCLUDED & EXCEPTION REPORTED**; zero silent promotion. |
| **T162** | PIM Precedence (Partial Historical) | Orphan user with zero properties, zero PIM, only historical residual rows | Assigned Priority 8 `ORPHAN_WITH_PARTIAL_HISTORICAL_DATA` -> **EXCLUDED & EXCEPTION REPORTED**. |
| **T163** | PIM Precedence (Ambiguous Legacy) | Unclassified `public.users` row not matching Priorities 1–9 | Assigned Priority 10 `AMBIGUOUS_LEGACY` -> **EXCLUDED & ABORTS `006`** until resolved. |
