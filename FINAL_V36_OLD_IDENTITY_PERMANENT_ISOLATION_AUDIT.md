# DPDC Bill Manager 2.0 — v3.6 Old Identity Permanent Isolation Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.6` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## Verification of All 10 Paths Against `auth_user_id_old`

| Path | Mechanism Denying `auth_user_id_old` | Residual Limitation (Honest) |
| :--- | :--- | :--- |
| **1. PostgREST** | `is_current_session_valid()` returns `FALSE` (`is_permanently_revoked = TRUE`, `rotation_pending = TRUE`, `auth.sessions` deleted). | None on server. |
| **2. RLS (All Tables)** | Every policy invokes `is_current_session_valid()` + zero `property_memberships`/`tenancies`. | None on server. |
| **3. Storage (`dpdc-bill-pdfs`, `dpdc-attachments`, `dpdc-backups`)** | `storage.objects` RLS denies `SELECT`/`INSERT`/`UPDATE`/`DELETE` via `is_current_session_valid()` + `can_access_tenancy()`/`is_active_owner()`. | **Already-issued `<= 60s` signed URLs** bypass Storage RLS until expiry (`FINAL_V35_SIGNED_URL_REVOCATION_AND_OFFLINE_CACHE_AUDIT.md`). |
| **4. Edge Functions** | Every Edge Function validates JWT + `is_current_session_valid()` / `can_access_tenancy()` -> `401`/`403`. | None on server. |
| **5. Signed URL Generation** | `createSignedUrl()` fails `storage.objects` `SELECT` RLS immediately. | Does not revoke pre-existing 60s URLs. |
| **6. Invitation Acceptance** | Old invitations marked `'cancelled'`; `is_current_session_valid()` denies `old`. | None. |
| **7. Password Setup** | `tenant_login_aliases` rebound to `new_auth_user_id`; `old` has no alias or activation token. | None. |
| **8. PIM** | `is_active_owner()` + `is_current_session_valid()` both return `FALSE`. | None. |
| **9. Sync (`sync_metadata`, `sync_history`)** | `is_current_session_valid()` returns `FALSE` + zero active memberships. | None. |
| **10. Offline Re-Authentication** | On reconnect, `old` is banned in GoTrue (`876000h`) + `auth.sessions` deleted -> client purges local Dexie Tenant cache. | Disconnected offline Dexie/exported files cannot be remotely wiped while offline (`FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`). |

**Delayed GoTrue Request Proof:** Because `auth_user_id_old` is banned, permanently revoked (`is_permanently_revoked = TRUE`), and holds zero memberships/tenancies, any delayed GoTrue `updateUserById()` targeting `auth_user_id_old` is **completely harmless** and cannot affect `auth_user_id_new`.
