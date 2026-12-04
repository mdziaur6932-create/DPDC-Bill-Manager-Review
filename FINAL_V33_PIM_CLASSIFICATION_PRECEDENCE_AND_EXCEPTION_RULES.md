# DPDC Bill Manager 2.0 — v3.3 PIM Classification Precedence & Exception Rules

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.3` (Documentation-Only Specification — **No Query Executed**; `006` NOT Created)

---

## 1. Deterministic Single-Bucket Precedence Order

Every `public.users` row is evaluated **top-to-bottom** and assigned to the **first matching bucket** so that every account belongs to **exactly one** deterministic bucket:

| Priority | Bucket | Exact Deterministic Condition | `006` Backfill Action |
| :---: | :--- | :--- | :--- |
| **1** | `DUPLICATE_OR_CONFLICT` | Duplicate `owner_memberships` rows, conflicting `properties.owner_id` vs `property_memberships`, or contradictory ownership state. | **FAIL-SAFE ABORT (`RAISE EXCEPTION`)** |
| **2** | `SUSPENDED_OWNER` | Account marked suspended prior to migration (`status = 'suspended'`). | **EXCLUDED from `'active'`** (`'suspended'` or manual review) |
| **3** | `VALID_LEGACY_OWNER` | Owns `>= 1` active/non-deleted `public.properties` row (including **Owner + Tenant** or **Owner + Manager** multi-property users who legitimately own Property A while renting/managing Property B). | **ELIGIBLE** for `owner_memberships (status = 'active')` |
| **4** | `TENANT_AND_MANAGER` | Zero owned properties, AND has both Tenant signals (`tenancies` / `tenant_login_aliases`) and Manager signals (`role = 'manager'`). | **EXCLUDED** (never promoted to Owner) |
| **5** | `TENANT_ONLY` | Zero owned properties, Tenant signals present, zero Manager signals. | **EXCLUDED** |
| **6** | `MANAGER_ONLY` | Zero owned properties, Manager signals present, zero Tenant signals. | **EXCLUDED** |
| **7** | `PIM_WITHOUT_OWNED_PROPERTY` | Zero owned properties, zero Tenant/Manager signals, **but** has 1.0 PIM/attachment/backup rows (`personal_information`, `dpdc-attachments`, `dpdc-backups`). | **EXCLUDED & EXCEPTION REPORTED** (requires Owner review before `006` — never silently promoted) |
| **8** | `ORPHAN_WITH_PARTIAL_HISTORICAL_DATA` | Zero owned properties, zero active memberships, zero PIM data, only historical/partial residual records. | **EXCLUDED & EXCEPTION REPORTED** |
| **9** | `ORPHAN_UNLINKED` | Zero owned properties, zero PIM/backup data, zero memberships/tenancies. | **EXCLUDED & EXCEPTION REPORTED** |
| **10** | `AMBIGUOUS_LEGACY` | Any remaining `public.users` row not matching Priorities 1–9. | **EXCLUDED & ABORTS `006`** until explicitly resolved |

---

## 2. Read-Only Exception Report Schema (Pre-`006` Gate)

Before `006` is applied, the read-only classification query must output an exception report for every non-`VALID_LEGACY_OWNER` or conflicting row containing:
- `user_id` (`UUID`)
- `assigned_bucket` (from Priorities 1–10)
- `classification_reason` (exact rule matched)
- `conflicting_evidence` (e.g., property count, tenancy count, manager count, PIM row count)
- `proposed_resolution` (e.g., *"Exclude non-owner"*, *"Confirm 1.0 PIM-only Owner without property before backfill"*, *"Resolve duplicate owner_id"*).

> **Zero Silent Promotion Guarantee:** Tenant-only, Manager-only, Tenant+Manager, Orphan, Suspended, `PIM_WITHOUT_OWNED_PROPERTY`, and `AMBIGUOUS_LEGACY` accounts are **never** silently promoted to `owner_memberships (status = 'active')`.
