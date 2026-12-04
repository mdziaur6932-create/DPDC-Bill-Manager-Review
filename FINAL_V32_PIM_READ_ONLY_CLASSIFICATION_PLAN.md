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

### Classification Buckets & Expected Counts
Every `public.users` row must land in **exactly one** deterministic bucket:
- `VALID_LEGACY_OWNER`: Has >= 1 `properties` row and/or 1.0 PIM/backup data, zero Tenant/Manager/conflict/suspended signals.
- `TENANT_ONLY`: Tenant indicators present, zero owned properties.
- `MANAGER_ONLY`: Manager indicators present, zero owned properties.
- `ORPHAN_UNLINKED`: Zero properties, zero PIM/backup data, zero memberships.
- `DUPLICATE_OR_CONFLICT`: Duplicate owner rows or `properties.owner_id` mismatch.
- `SUSPENDED_OWNER`: Marked suspended prior to migration.
- `AMBIGUOUS_UNCLASSIFIED`: Any remaining `public.users` row not cleanly matching the above.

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
