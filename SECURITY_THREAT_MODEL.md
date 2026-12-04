# DPDC Bill Manager 2.0 — Security Threat Model

---

## 1. Threat Vectors & Mitigations

| # | Threat | Current Vulnerability (1.0) | 2.0 Mitigation |
| :---: | :--- | :--- | :--- |
| **T1** | **Cross-Owner Data Access** | Single-owner `user_id` only; no multi-owner check | RLS helper `is_property_owner(property_id)` checks `property_memberships` (`role = 'owner'`, `status = 'active'`) bound to `auth.uid()`. |
| **T2** | **Cross-Tenant Data Leak** | `residents` has no auth binding; no tenant RLS exists | Tenant RLS scopes `bill_results`, `payments`, `meter_readings`, `units`, `tenancies` strictly to `tenancies.tenant_user_id = auth.uid()` AND `bill_status IN ('published', 'partially_paid', 'paid')`. |
| **T3** | **Local IndexedDB / Offline Cache Leak on Shared Device** | `signOutAccount()` does NOT clear Dexie tables; `UserContext` uses static `dpdc_local_user_id` | Bind `UserContext` to `auth.uid()`; on logout or account switch, purge/clear cached tables for the previous authenticated user (after checking pending sync ops). Never load another tenant's offline records. |
| **T4** | **Client-Side Menu Bypass / Direct API Calls** | UI hides routes only | Enforce authorization in PostgreSQL RLS + Edge/RPC functions AND local repository guards. Hiding a menu is never treated as security. |
| **T5** | **Invitation Hijacking / Replay** | No invitation system exists | Store only `SHA-256(token)` (`token_hash`) in `tenant_invitations`; enforce single-use, 7-day expiry, email/account verification on acceptance, and RPC `accept_tenant_invitation` checking `auth.uid()`. |
| **T6** | **Unauthorized Bill Tampering / Silent Destruction** | `trg_immutable_bill_results` blocks locked mutations, but no revision table exists | Keep `is_locked` immutability; published bill changes MUST go through audited `bill_revisions` preserving old snapshot + actor + reason. Tenants have zero `INSERT/UPDATE/DELETE` RLS on `bill_results` or `payments`. |
| **T7** | **Former Tenant Viewing Next Tenant's Bills** | Not applicable in 1.0 | RLS checks `tenancies.tenant_user_id = auth.uid()` on each `bill_results.tenancy_id`, so Tenant A can only see bills tied to Tenant A's own tenancy UUID, never Tenant B's subsequent tenancy on the same flat. |
| **T8** | **Service-Role Key Exposure** | Clean in 1.0 (only anon key in `.env`) | Continue strict ban on `service_role` key in Vite, Capacitor APK/AAB, and Tauri EXE bundles. |
| **T9** | **Storage Bucket / PDF Exposure** | Bucket policies check `auth.uid() = folder[1]` | Extend private Storage policies (`dpdc-attachments`, `dpdc-backups`, `dpdc-bill-pdfs`) so Owners access their property folder and Tenants can only read their own published bill PDF paths. |
