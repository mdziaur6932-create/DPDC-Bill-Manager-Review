# DPDC Bill Manager 2.0 — Final Security Corrections Report (v2.2)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.2` (Documentation-Only Security Correction)  
**Phase B1 Status:** **NOT Started (Awaiting Explicit Owner Approval)**

---

## 1. Summary of v2.2 Security Corrections

| # | Area | Previous Gap (v2.1) | v2.2 Correction |
| :---: | :--- | :--- | :--- |
| **1** | **Mandatory Password Change Enforcement** | Relied primarily on React `ForcePasswordChangeScreen` navigation when `must_change_password = TRUE`. | Enforced server-side via `public.has_completed_password_setup()` in PostgreSQL RLS so **all** Tenant data reads/writes and Storage PDFs are denied while `must_change_password = TRUE` (applies to both User ID and Gmail login; `accept_tenant_invitation` remains narrowly scoped for onboarding per `v2.3`). |
| **2** | **Property-Scoped Suspension** | Suspending a Tenant touched `private.tenant_login_aliases.status = 'suspended'`, risking lockout on unrelated properties where the user is an Owner, Manager, or active Tenant. | Separated **Property-Scoped Suspension** (`property_memberships.status = 'suspended'` for one property only) from **Global Account Suspension** (`private.tenant_login_aliases.status = 'suspended'` + Auth ban). |
| **3** | **PostgreSQL Partial Unique Index Syntax** | Used invalid table-level `UNIQUE (parent_payment_id) WHERE ...` syntax in documentation. | Corrected to valid PostgreSQL `CREATE UNIQUE INDEX uniq_single_reversal_per_payment ON public.payments (parent_payment_id) WHERE entry_type = 'reversal' AND deleted_at IS NULL;` plus parent-child & reversal-of-reversal prevention trigger. |
| **4** | **Private Schema Privilege Audit** | Assumed naming a schema `private` was sufficient isolation. | Added explicit PostgREST exposed-schema verification (`public` only), explicit `REVOKE ALL` from `PUBLIC, anon, authenticated` on `SCHEMA private` and all tables, and `service_role` least-privilege Edge Function access. |
| **5** | **Historical Tenant RLS Matrix** | Described historical read access in prose without a table-by-table read/write matrix. | Added an explicit table-by-table Historical Tenant RLS matrix (`status = 'historical'`) enforcing strict read-only access to own past published bills/payments/PDFs and total denial of writes and next-tenant data. |
| **6** | **Safe Migration Rollback** | Proposed a `006_rollback.sql` dropping new tables without guarding against post-migration writes. | Restricted destructive rollback strictly to pre-write dry-runs; once post-migration records exist, **forward-fix migrations are mandatory** alongside pre- and post-migration backups. |
| **7** | **Extended Security Tests (`T18`–`T26`)** | Stopped at `T17`. | Added 9 negative & concurrency tests (`T18`–`T26`) covering API bypass, property-scoped vs global suspension, payment parent/concurrency, `private` schema denial, historical read-only, and safe rollback guards. |
