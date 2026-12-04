# DPDC Bill Manager 2.0 — v3.1 PIM Backfill Precondition Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.1` *(Expanded in `v3.2` by the read-only classification procedure & acceptance criteria in `FINAL_V32_PIM_READ_ONLY_CLASSIFICATION_PLAN.md` — Phase B1 NOT Approved; `006` NOT Created)*

---

## 1. Meaning & Lifecycle of `public.users` in 1.0 vs 2.0

- **DPDC 1.0 (`001`–`005`):** Single-owner architecture; every row in `public.users` represented a 1.0 Owner using `auth.uid() = user_id`.
- **DPDC 2.0 (`006`+):** `public.users` is the canonical profile table shared by Owners, Tenants, Managers, and potentially orphaned Auth users. Therefore, **not every `public.users` row in 2.0 is an Owner**, and `006` must **never** blindly backfill `public.owner_memberships` for all `public.users` rows without strict preconditions.

---

## 2. Mandatory Pre-Backfill Classification & Preconditions

Before `006` inserts **any** row into `public.owner_memberships`, a pre-migration classification query must inspect every `public.users` row and categorize it:

| Classification | Criteria | Backfill Action |
| :--- | :--- | :--- |
| **1. Valid Legacy 1.0 Owner** | Has >= 1 `public.properties` row (or 1.0 `personal_information` / `dpdc-attachments` / `dpdc-backups` data) AND zero Tenant/Manager/orphan indicators. | Eligible for `owner_memberships (status = 'active')` backfill. |
| **2. Tenant-Only Account** | Appears in `tenancies.tenant_user_id` or `tenant_login_aliases` with zero owned properties. | **EXCLUDED** (never granted `owner_memberships`). |
| **3. Manager-Only Account** | Appears only with `'manager'` role and zero owned properties. | **EXCLUDED**. |
| **4. Orphan / Unlinked Account** | Zero properties, zero PIM/vault data, zero memberships. | **EXCLUDED** (flagged for manual review). |
| **5. Duplicate / Conflicting Membership** | Duplicate `owner_memberships` or conflicting `properties.owner_id`. | **FAIL-SAFE ABORT** (`RAISE EXCEPTION`) until resolved. |
| **6. Ambiguous Legacy Account** | `public.users` row with mixed or unclassified signals (e.g., no properties and no clear role). | **EXCLUDED & REPORTED**; migration fails safely unless explicitly resolved in classification report. |
| **7. Suspended Owner** | Account marked suspended prior to migration. | Backfilled only as `status = 'suspended'` (never `'active'`) or excluded pending review. |

### Pre-Migration Count & Classification Report
Migration `006` must output/record counts for all 7 categories before committing, fail safely if any duplicate/conflict or unresolved ambiguous account would be silently promoted, and preserve 100% of existing 1.0 PIM data and the offline **Local-Only Owner** Dexie workflow.
