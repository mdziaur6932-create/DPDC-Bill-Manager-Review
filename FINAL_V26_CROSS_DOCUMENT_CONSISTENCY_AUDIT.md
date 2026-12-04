# DPDC Bill Manager 2.0 — v2.6 Cross-Document Consistency Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.6` (Documentation-Only Audit)

---

## 1. Consistency Alignment Across All Security & Provisioning Documents

All 8 referenced documents were audited and aligned to `v2.6`:
1. **`FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md`:** Replaced `pg_catalog.nullif` with `NULLIF(...)` and added `v2.6` cross-reference for `not_after`, `refreshed_at` (`COALESCE`), and `private.auth_policy_config` inactivity/timebox checks.
2. **`FINAL_V25_PASSWORD_CHANGE_WORKFLOW_CORRECTION.md`:** Preserved atomic sequence (`new_session` → `min_session_created_at` + `must_change_password = FALSE`) and aligned with `T37`–`T46` in `v2.6`.
3. **`FINAL_V25_CROSS_DOCUMENT_CONSISTENCY_AUDIT.md`:** Preserved v2.5 audit trail and noted `v2.6` `NULLIF` + inactivity/timebox extension.
4. **`FINAL_V25_REMAINING_SECURITY_GAPS.md`:** Linked to `FINAL_V26_REMAINING_SECURITY_GAPS.md` for `auth_policy_config` sync requirement.
5. **`FINAL_V22_TENANT_ACCESS_AND_SESSION_ENFORCEMENT.md`:** Confirmed `has_completed_password_setup()` requires `is_current_session_valid()` (`v2.6`).
6. **`FINAL_SECURITY_AND_RLS_SPECIFICATION.md`:** Confirmed `is_property_owner()`, `can_access_tenancy()`, `has_completed_password_setup()`, and Tenant `dpdc-bill-pdfs` Storage policies all enforce `is_current_session_valid()` (`v2.6`).
7. **`FINAL_TENANT_ACCOUNT_PROVISIONING_AND_RECOVERY.md`:** Confirmed global suspension sets `min_session_created_at = NOW()` + Auth ban, while property-scoped suspension affects only that `property_memberships` row.
8. **`FINAL_PHASE_B_APPROVAL_CHECKLIST.md`:** Updated Owner sign-off item to reference the `v2.6` package and tests `T01`–`T46`.
