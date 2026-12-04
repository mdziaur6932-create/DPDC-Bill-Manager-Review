# DPDC Bill Manager 2.0 — v2.9 End-to-End RLS & Storage Policy Chain Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.9` (Documentation-Only Policy Audit)

---

## 1. Full Helper & Policy Chain Verification

| Helper / Policy | Calls `is_current_session_valid()`? | Checks Freshness (`last_verified_at + max_verification_age`)? | Orphan / Unlinked User Result | Client UI Reliance? |
| :--- | :---: | :---: | :---: | :---: |
| `public.is_current_session_valid()` | Self | **Yes** | Passes only if `user_session_controls` + `auth.sessions` exist | **None** |
| `public.is_property_owner(p_property_id)` | **Yes** | **Yes** | **DENY** (no `property_memberships` `'owner'` row) | **None** |
| `public.can_access_tenancy(p_tenancy_id)` | **Yes** | **Yes** | **DENY** (no `tenancies` / `property_memberships` row) | **None** |
| `public.has_completed_password_setup()` | **Yes** | **Yes** | Blocks all Tenant data if `must_change_password = TRUE` | **None** |
| `public.is_authorized_manager(p_property_id, key)` | **Yes** | **Yes** | **DENY** (no `'manager'` membership) | **None** |
| `storage.objects`: `dpdc-bill-pdfs` | **Yes** (via Owner/Tenant helpers) | **Yes** | **DENY** | **None** |
| `storage.objects`: `dpdc-attachments` & `dpdc-backups` | **Yes** (`is_current_session_valid()`) | **Yes** | **DENY** (`v2.9`: requires active `public.owner_memberships` row!) | **None** |
| `public.personal_information` & PIM tables | **Yes** (`is_current_session_valid()`) | **Yes** | **DENY** (`v2.9`: requires active `public.owner_memberships` row!) | **None** |

> **v2.9 / v3.0 Hardening Catch:** Previously `dpdc-attachments`, `dpdc-backups`, and `personal_information` checked `auth.uid() = user_id` (plus `is_current_session_valid()`), which would allow an orphaned or Tenant-only user to insert rows under their own `auth.uid()`. Requiring an active `public.owner_memberships` row (`status = 'active'`) closes this gap completely, while Migration `006` backfills `owner_memberships` for all existing 1.0 Owners to guarantee zero regression (`FINAL_V30_PIM_AUTHORIZATION_SCOPE_AUDIT.md`, `FINAL_V30_POLICY_BY_POLICY_RLS_STORAGE_MATRIX.md`).
