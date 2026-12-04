# DPDC Bill Manager 2.0 — v3.2 PIM Backfill Read-Only Classification Plan

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.2` *(Expanded with 10-priority deterministic precedence & exception report schema in `FINAL_V33_PIM_CLASSIFICATION_PRECEDENCE_AND_EXCEPTION_RULES.md` — `006` NOT Created or Executed)*

---

## 1. Read-Only Pre-Migration Classification Procedure (Pre-`006` Gate)

Before `006_phase_b1_multi_property_security_foundation.sql` is drafted or executed, a **strictly read-only** diagnostic query inspects every `public.users` row across:
1. `public.properties` (`owner_id` / `user_id`),
2. `public.property_memberships` (if pre-existing),
3. `public.tenancies` & `private.tenant_login_aliases` (Tenant indicators),
4. Manager memberships (`role = 'manager'`),
5. PIM tables (`personal_information`, `information_categories`, `information_attachments`, `backup_records`) & Storage (`dpdc-attachments`, `dpdc-backups`),
6. Duplicate/conflicting owner rows and suspended status indicators.

### Classification Buckets & Expected Counts *(Aligned with v3.3 10-Priority Precedence)*
Every `public.users` row must land in **exactly one** deterministic bucket evaluated in the exact 10-priority order defined in `FINAL_V33_PIM_CLASSIFICATION_PRECEDENCE_AND_EXCEPTION_RULES.md`:
1. `DUPLICATE_OR_CONFLICT` -> **FAIL-SAFE ABORT**
2. `SUSPENDED_OWNER` -> **EXCLUDED from `'active'`**
3. `VALID_LEGACY_OWNER` (owns `>= 1` non-deleted `public.properties` row, including Owner+Tenant / Owner+Manager) -> **ELIGIBLE for `owner_memberships (status = 'active')`**
4. `TENANT_AND_MANAGER` -> **EXCLUDED**
5. `TENANT_ONLY` -> **EXCLUDED**
6. `MANAGER_ONLY` -> **EXCLUDED**
7. `PIM_WITHOUT_OWNED_PROPERTY` (1.0 PIM/attachment rows without any owned property) -> **EXCLUDED & EXCEPTION REPORTED** (zero silent Owner promotion)
8. `ORPHAN_WITH_PARTIAL_HISTORICAL_DATA` -> **EXCLUDED & EXCEPTION REPORTED**
9. `ORPHAN_UNLINKED` -> **EXCLUDED & EXCEPTION REPORTED**
10. `AMBIGUOUS_LEGACY` -> **EXCLUDED & ABORTS `006`** until resolved.

---

## 2. Exception Output & Mandatory Acceptance Criteria Before `006` Proceeds

1. **Zero Silent Promotion Rule:** Only `VALID_LEGACY_OWNER` rows are eligible for `owner_memberships (status = 'active')` backfill. `AMBIGUOUS_UNCLASSIFIED`, `ORPHAN_UNLINKED`, `TENANT_ONLY`, and `MANAGER_ONLY` rows are **never** silently promoted.
2. **Pre-`006` Acceptance Criteria (All Must Pass):**
   - `SUM(all classification bucket counts) == COUNT(*) FROM public.users` (100% account coverage, zero uncounted rows).
   - `DUPLICATE_OR_CONFLICT count == 0`.
   - `AMBIGUOUS_UNCLASSIFIED count == 0` (or every exception row is explicitly reviewed and resolved by the Owner before `006` runs).
   - `TENANT_ONLY` and `MANAGER_ONLY` counts are explicitly excluded from `owner_memberships` backfill.
   - Pre-migration Dexie JSON backup & offline PIM passphrase verification completed (`FINAL_PHASE_B_APPROVAL_CHECKLIST.md`).
3. **Fail-Safe Abort:** Inside `006` itself, re-run the classification assertion at transaction start; if any `DUPLICATE_OR_CONFLICT` or unresolved `AMBIGUOUS_UNCLASSIFIED` row exists, **`RAISE EXCEPTION` and roll back `006` completely**.
