# DPDC Bill Manager 2.0 — v2.7 Cross-Document Security Audit & Policy-to-Helper Matrix

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.7` (Documentation-Only Audit)

---

## 1. Cross-Document Discrepancies Found & Corrected in v2.7

1. **`FINAL_V22_TENANT_ACCESS_AND_SESSION_ENFORCEMENT.md`:** Previously omitted `is_current_session_valid()` in `has_completed_password_setup()` and omitted `min_session_created_at = NOW()` on Global Suspension. **Corrected in v2.7.**
2. **`FINAL_TENANT_ACCOUNT_PROVISIONING_AND_RECOVERY.md`:** Previously omitted `private.user_session_controls` initialization in provisioning, omitted `min_session_created_at` update in `Permanent Password Update`, and omitted `min_session_created_at = NOW()` in Global Suspension. **Corrected in v2.7.**
3. **`FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md` & `FINAL_V26_SESSION_VALIDITY_CORRECTION.md`:** Previously used `NOT EXISTS` on `private.user_session_controls` (fail-open) and allowed missing `auth_policy_config` row to pass. **Corrected in v2.7 to fail-closed.**
4. **`FINAL_SECURITY_AND_RLS_SPECIFICATION.md`:** Updated to include `is_current_session_valid()` on Owner, Tenant, Manager, and Storage helpers, plus fail-closed `user_session_controls` and `auth_policy_config`.

---

## 2. Authoritative Policy-to-Helper Matrix

| Sensitive Table / Resource | Owner Access Helper | Tenant Access Helper | Session Validity Enforced? |
| :--- | :--- | :--- | :---: |
| `properties` / `floors` / `units` | `is_property_owner(property_id)` | `can_access_tenancy(...)` + `has_completed_password_setup()` | **Yes** (inside all 3 helpers) |
| `tenancies` | `is_property_owner(property_id)` | `can_access_tenancy(id)` + `has_completed_password_setup()` | **Yes** |
| `meters` / `meter_readings` | `is_property_owner(property_id)` | `can_access_tenancy(...)` + `has_completed_password_setup()` + `is_published_to_tenant` | **Yes** |
| `bill_results` / `bill_line_items` / `bill_revisions` | `is_property_owner(property_id)` | `can_access_tenancy(tenancy_id)` + `has_completed_password_setup()` + published status | **Yes** |
| `payments` | `is_property_owner(property_id)` | `can_access_tenancy(...)` + `has_completed_password_setup()` | **Yes** |
| `announcements` | `is_property_owner(property_id)` | `can_access_tenancy(...)` (`active` only) + `has_completed_password_setup()` | **Yes** |
| `recharges` / `tariff_slabs` / `charge_items` / `audit_logs` / PIM | `is_property_owner(property_id)` / `auth.uid() = user_id` + `is_current_session_valid()` | **DENY** | **Yes** |
| `storage.objects` (`dpdc-bill-pdfs`) | `is_property_owner(folder[2])` | `can_access_tenancy(folder[4])` + `has_completed_password_setup()` + published bill | **Yes** |
| `storage.objects` (`dpdc-attachments`, `dpdc-backups`) | `auth.uid() = folder[1]` + `is_current_session_valid()` | **DENY** | **Yes** |
