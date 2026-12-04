# DPDC Bill Manager 2.0 — v2.3 Remaining Security Gaps & Pre-Implementation Risks

**Project Root:** `D:\All APK\DPDC`  
**Status:** Documentation-Only Audit — **Phase B1 NOT Started**

---

## 1. Specification-Level Gaps Resolved
- **Invitation / Mandatory Password Change Deadlock:** **RESOLVED** in `FINAL_V23_AUTHENTICATION_WORKFLOW_CORRECTION.md` (Method A/B allow `pending_activation` login → `accept_tenant_invitation` activates membership while `must_change_password` remains `TRUE` → all Tenant RLS data remains blocked → `complete-first-login-password-change` server-verifies temporary password before setting `must_change_password = FALSE`).
- **Property-Scoped vs Global Suspension:** **RESOLVED** (`property_memberships.status = 'suspended'` vs explicit global alias + Auth suspension).
- **Payment Partial Unique Index & Ledger Constraints:** **RESOLVED** (`CREATE UNIQUE INDEX ... WHERE`, signed `CHECK` constraints, `FOR UPDATE`, no reversal-of-reversal).
- **`private` Schema Privileges & `SET search_path = ''`:** **RESOLVED**.

---

## 2. Remaining Operational / Pre-Implementation Items (To Address in B1–C)

| # | Item | Category | Mitigation Plan |
| :---: | :--- | :--- | :--- |
| **R1** | **Offline First-Time Username Login** | Operational Limitation | Method A (`tenant-username-login`) requires internet for initial login because `private.tenant_login_aliases` is server-side only; offline access works only after an authenticated session is cached. Document clearly in user onboarding. |
| **R2** | **Supabase Edge Function Deployment & Secrets** | Infrastructure Dependency | `tenant-username-login`, `provision-tenant-account`, and `complete-first-login-password-change` require `SUPABASE_SERVICE_ROLE_KEY` configured in Supabase Edge Runtime secrets (never in `.env` client files or APK/EXE bundles) and PostgREST Exposed Schemas verified to exclude `private`. |
| **R3** | **Git Repository Initialization in `D:\All APK\DPDC`** | Safety Prerequisite | `.git` is not initialized in `D:\All APK\DPDC`; initialize Git and commit the 1.0 + Phase A baseline before Phase B1 edits. |
| **R4** | **Live Multi-Account Runtime Verification** | Pending Execution | All `T01`–`T27` tests are specification-level until Phase B2/C executes them against a real Supabase test project and real devices. |
