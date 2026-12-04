# DPDC Bill Manager 2.0 — v3.4 Security Test Matrix (`T164`–`T173`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.4` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

> **Status Notice:** Every test case `T164`–`T173` below is **SPECIFICATION-ONLY — NOT EXECUTED**.

---

## v3.4 Security Test Cases (`T164`–`T173`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY — NOT EXECUTED**) |
| :--- | :--- | :--- | :--- |
| **T164** | Historical Regression (`T110`/`T112`/`T115`) | Worker A times out in `auth_request_started`; automated timer or second worker attempts automatic takeover | **REJECTED** — no automatic stale takeover on `auth_result_unknown`; account stays in `recovery_required` with `rotation_pending = TRUE`. |
| **T165** | Time-Only Proof Rejection | Recovery runs after 120-second cooldown | Cooldown acts only as optional operational rate-limit; recovery documentation & logic never claim 120s proves remote GoTrue termination. |
| **T166** | Late GoTrue Overwrite | Delayed Worker A request overwrites `tempPassword_R` in GoTrue *after* recovery cleared `rotation_pending = FALSE` | Tenant cannot log in with `tempPassword_R`; `must_change_password = TRUE` remains `TRUE` in `private.tenant_login_aliases`. |
| **T167** | Mismatch Handling | Delivered temporary password stops working after late GoTrue mutation | Tenant reports failed login; Owner runs **Lock & Re-Issue** (`rotation_pending = TRUE` pre-Auth -> fresh synchronous `updateUserById` -> atomic DB commit). |
| **T168** | Business Data Protection | Attacker or Tenant authenticates with unexpected `pw_A` while `must_change_password = TRUE` | **ZERO business data exposed** — `has_completed_password_setup()` returns `FALSE` on all Tenant PostgREST queries. |
| **T169** | Storage Enforcement | Authenticated session with `must_change_password = TRUE` attempts `dpdc-bill-pdfs` or `dpdc-attachments` access | **DENIED** by `storage.objects` RLS (`can_access_tenancy()` / `is_active_owner()`). |
| **T170** | Edge Function AuthZ | Authenticated session with `must_change_password = TRUE` or `rotation_pending = TRUE` calls privileged Edge Function | **DENIED** server-side by `is_property_owner()` / `is_current_session_valid()` / `can_access_tenancy()`. |
| **T171** | Offline Limitation | Disconnected device holds pre-revocation Dexie Tenant cache or exported PDF when `rotation_pending` is set on server | Server cannot wipe offline device while disconnected; client purges local Dexie Tenant cache on next online session-invalidity check. |
| **T172** | Owner Notification | Late GoTrue overwrite occurs without GoTrue webhook | Honest behavior: no automatic push detection; Owner notified by Tenant login failure / telemetry and triggers explicit re-lock & recovery. |
| **T173** | SQL Governance Compat | Governance proc logs system config change against `001` `audit_logs` vs `006` `private.auth_policy_audit_logs` | Uses `details_json` + `entity_type` + nullable/dedicated system audit table (`006`) without violating `001` `user_id NOT NULL`. |
