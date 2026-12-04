# DPDC Bill Manager 2.0 — v3.2 RLS & Storage Policy Closure

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.2` (Documentation-Only Closure — Phase B1 NOT Approved; `006`/`007` NOT Created)

---

## 1. Resolution of v3.1 Open Policy Questions

1. **Tenant `SELECT` Scope on `public.recharges` — RESOLVED: DENY (Owner/Manager Only):**
   - `public.recharges` stores main-meter DPDC prepaid recharge transactions and operational balances. Tenants receive itemized charges through published `bill_results` and `bill_line_items` (`can_access_tenancy()`).
   - **Closure Decision:** `public.recharges` in `006`/`007` is **Owner (`is_property_owner(property_id)`) and Scope-Gated Manager (`is_authorized_manager(property_id, 'view_reports')`) only**. Tenants, Orphans, and Suspended accounts are **DENIED**.
2. **Orphan Membership Guard on `public.sync_metadata` & `public.sync_history` — RESOLVED:**
   - **Closure Decision:** Both tables in `006` must require `auth.uid() = user_id AND public.is_current_session_valid() AND (public.is_active_owner() OR EXISTS (SELECT 1 FROM public.property_memberships pm WHERE pm.user_id = auth.uid() AND pm.status IN ('active', 'historical')))`.
   - Orphaned Auth users and Suspended accounts with no valid active/historical role are **DENIED**.
3. **Storage `UPDATE` `USING` and `WITH CHECK` on `dpdc-attachments` & `dpdc-backups` — RESOLVED:**
   - Inspected `005` `dpdc_private_storage_update` specified `USING` without an explicit `WITH CHECK`.
   - **Closure Decision (`006`/`007`, Specified Only):** `dpdc_owner_vault_storage_update` must specify **both** `USING` and `WITH CHECK` requiring `bucket_id IN ('dpdc-attachments', 'dpdc-backups') AND auth.uid()::text = (storage.foldername(name))[1] AND public.is_active_owner() AND public.is_current_session_valid()`.

---

## 2. Universal Session Validity & `rotation_pending` Enforcement

- **Every** RLS policy and Storage policy in `006`/`007` calls `public.is_current_session_valid()` (directly or via `is_property_owner`, `can_access_tenancy`, `has_completed_password_setup`, `is_authorized_manager`, `is_active_owner`).
- While `private.user_session_controls.rotation_pending = TRUE`, `is_current_session_valid()` returns **`FALSE`** across every protected table and Storage bucket.

| Role / Account State | `recharges` | `sync_metadata` / `sync_history` | PIM & `dpdc-attachments`/`dpdc-backups` | Property/Billing Data | `rotation_pending = TRUE` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Owner (`active`)** | Allow (own prop) | Allow (own) | Allow (own vault) | Allow (own prop) | **DENY** |
| **Tenant (`active` / `historical`)** | **DENY** | Allow (own) | **DENY** | Allow own published (`active`/`historical`) | **DENY** |
| **Manager (`active`, scoped)** | Scope `SELECT` | Allow (own) | **DENY** | Scope-gated (`permissions_json`) | **DENY** |
| **Multi-Property User (Owner A + Tenant B)** | Allow A / **DENY** B | Allow (own) | Allow own vault | Owner A / Tenant B only | **DENY** |
| **Orphan Auth User** | **DENY** | **DENY** | **DENY** | **DENY** | **DENY** |
| **Suspended Account** | **DENY** | **DENY** | **DENY** | **DENY** | **DENY** |

> **Inspected vs Specified Only:** All `001`–`005` policies remain as inspected in `FINAL_V31_EXHAUSTIVE_RLS_STORAGE_POLICY_INVENTORY.md`. All `006`/`007` rules above are **Specified Only** and will be implemented only after Phase B1 approval.
