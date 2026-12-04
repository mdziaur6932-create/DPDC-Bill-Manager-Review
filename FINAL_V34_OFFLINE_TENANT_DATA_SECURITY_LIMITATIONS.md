# DPDC Bill Manager 2.0 — v3.4 Offline Tenant Data Security Limitations

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.4` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Honest Boundary: Server Revocation vs Offline Device State

PostgreSQL RLS, `rotation_pending`, `min_session_created_at`, and `auth.sessions` deletion enforce **server-side** denial on Supabase PostgREST, Storage, and Edge Functions.

**Critical Reality:** PostgreSQL RLS and Supabase Auth **do NOT delete, encrypt, or revoke previously downloaded data already stored offline on a disconnected client device**.

| Local Device Artifact | Can Server RLS / `rotation_pending` Revoke It Offline? | Actual Client Mitigation When Online / Re-Authenticated |
| :--- | :---: | :--- |
| **Offline IndexedDB / Dexie Cached Tenant Data** | **No** (while device is offline or before app checks server). | On next online startup, session refresh, or account switch, client checks session validity / `auth.uid()` mismatch and purges Tenant Dexie stores (`FINAL_V25_SESSION_INVALIDATION_AND_RLS_SECURITY_DESIGN.md`). |
| **Local App Sessions (`localStorage` / Capacitor Storage)** | **No** (token stays in device storage until cleared or expired). | Next server call fails `is_current_session_valid()` (`401`/`403`/RLS empty, or `is_permanently_revoked = TRUE` per `FINAL_V36_OLD_IDENTITY_PERMANENT_ISOLATION_AUDIT.md`) -> client signs out locally and purges local Dexie Tenant cache. |
| **Previously Downloaded Files / Exported Bill PDFs** | **No** (OS filesystem copies outside the app cannot be remotely deleted). | Signed URLs expire in `60s` on server; future downloads are blocked by `storage.objects` RLS. |
