# DPDC Bill Manager 2.0 — v3.4 Post-Recovery Account Protection Matrix

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.4` *(Updated in `v3.5` by `FINAL_V35_POST_ACTIVATION_LATE_AUTH_MUTATION_AUDIT.md`, `FINAL_V35_TENANT_IDENTITY_REPLACEMENT_ARCHITECTURE.md`, and `FINAL_V35_SIGNED_URL_REVOCATION_AND_OFFLINE_CACHE_AUDIT.md`: `must_change_password = TRUE` protects pre-activation only; `auth_result_unknown` requires Tenant Identity Replacement to protect post-activation, and already-issued 60s signed URLs bypass Storage RLS until expiry — Phase B1 NOT Approved)*

---

## 1. Independent Server-Side Gate Check (`must_change_password` vs `rotation_pending`)

- **`rotation_pending` (`private.user_session_controls`):** Checked inside `public.is_current_session_valid()` on **every** protected RLS and Storage policy. Denies **all** access (Owner, Tenant, Manager, PIM, Storage) while `TRUE`.
- **`must_change_password` (`private.tenant_login_aliases`):** Checked **independently** inside `public.has_completed_password_setup()`, which is required by `public.can_access_tenancy()` and every Tenant business-data RLS/Storage policy.
- **Why Both Are Required:** Even if `rotation_pending` is `FALSE` after recovery **and** a late GoTrue mutation unexpectedly overwrote `tempPassword_R` with `pw_A`, an attacker or Tenant authenticating with `pw_A` still has `must_change_password = TRUE` in `private.tenant_login_aliases` — and therefore **cannot pass `has_completed_password_setup()`** on any Tenant business-data path.

---

## 2. End-to-End Protection Matrix (Post-Recovery Credential Mismatch)

| Protected Surface | Server-Enforced Denial (`must_change_password = TRUE` or `rotation_pending = TRUE`) | Client-Side UI Restriction | Previously Downloaded Offline Data |
| :--- | :--- | :--- | :--- |
| **PostgREST Table Access (Billing, Payments, Units, Readings, Tenancies)** | **Server-Enforced DENY:** `can_access_tenancy()` requires `has_completed_password_setup()` (`must_change_password = FALSE` AND `is_current_session_valid()`). | Redirects to onboarding / password-change screen. | Cannot be remotely wiped while device is offline (`FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`). |
| **Supabase Storage (`dpdc-bill-pdfs`: SELECT/INSERT/UPDATE/DELETE)** | **Server-Enforced DENY:** `SELECT` requires `can_access_tenancy()` (`has_completed_password_setup()` + `is_current_session_valid()`); `INSERT`/`UPDATE`/`DELETE` denied to Tenants. | Download/preview buttons hidden. | Previously saved PDFs on device storage remain local until device OS/user removes them. |
| **Supabase Storage (`dpdc-attachments`, `dpdc-backups`)** | **Server-Enforced DENY:** Requires `is_active_owner()` + `is_current_session_valid()` (`rotation_pending IS NOT TRUE`). | Hidden from Tenant UI. | Local Owner backups unaffected. |
| **Supabase Edge Functions & Privileged Endpoints** | **Server-Enforced DENY:** Every Edge Function validates JWT + `is_property_owner()` / `can_access_tenancy()` / `is_current_session_valid()` server-side. | Disabled in UI. | N/A (server-only). |
| **Tenant Invitation Acceptance (`accept_tenant_invitation`)** | **Server-Enforced Gate:** Requires valid `auth.uid()`, verified Gmail (`email_confirmed_at IS NOT NULL`), matching `SHA-256(token)` in `tenant_invitations`, and `is_current_session_valid()` (`rotation_pending IS NOT TRUE`). | Onboarding step only. | N/A. |
| **Password Setup (`complete-tenant-password-setup`)** | **Server-Enforced Gate:** Requires current valid session (`rotation_pending IS NOT TRUE`) + verifies current password before clearing `must_change_password = FALSE`. | Mandatory first-login screen. | N/A. |
| **PIM Tables (`personal_information`, etc.)** | **Server-Enforced DENY:** Requires `is_active_owner()` + `is_current_session_valid()`. Tenants/Orphans have zero access. | Hidden from Tenant UI. | Owner-only local vault. |
| **Sync Metadata & Sync History (`sync_metadata`, `sync_history`)** | **Server-Enforced DENY during `rotation_pending = TRUE`:** Requires `is_current_session_valid()` + active/historical membership (`FINAL_V32_RLS_STORAGE_POLICY_CLOSURE.md`). | Sync paused until active session. | Local Dexie queue stays local until next authorized sync. |
| **PDF / Export / Download Endpoints** | **Server-Enforced DENY:** Signed URLs (`60s`) enforce `storage.objects` `SELECT` RLS (`can_access_tenancy()` + `has_completed_password_setup()`). | Export hidden. | Previously exported local files cannot be remotely revoked. |

---

## 3. Late GoTrue Mutation Detection & Safe Re-Lock Workflow

1. **How the Owner Learns:** Because GoTrue exposes no mutation-status webhook or sequence number, there is **no automatic push detection**. The Owner learns when the Tenant reports that `tempPassword_R` fails login (or via failed-login telemetry if enabled).
2. **Safe Re-Lock:** Owner opens Tenant Provisioning -> clicks **Lock & Re-Issue Temporary Credential**, which immediately commits `rotation_pending = TRUE` (`DB RPC #1`), denying any active sessions, and runs a fresh synchronous rotation (`updateUserById` -> `auth_result_confirmed` -> atomic DB commit).
3. **If Unexpected Password Authenticates:** Even if someone authenticated with `pw_A`, `must_change_password = TRUE` remains `TRUE` in `private.tenant_login_aliases`, so **zero Tenant business data, PDFs, or PIM records are accessible** via PostgREST, Storage, or Edge Functions.
