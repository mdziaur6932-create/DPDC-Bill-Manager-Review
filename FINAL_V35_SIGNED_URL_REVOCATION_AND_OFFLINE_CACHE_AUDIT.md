# DPDC Bill Manager 2.0 — v3.5 Signed URL Revocation & Offline Cache Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.5` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Supabase Storage Signed URL Behavior (Verified from Supabase Docs)

| Question | Verified Fact |
| :--- | :--- |
| **Does revoking `auth.sessions` invalidate an already-issued signed URL?** | **NO.** Signed URLs are self-contained bearer tokens carrying a cryptographic signature and `exp` timestamp. Session revocation (`DELETE FROM auth.sessions`, `min_session_created_at`, `rotation_pending = TRUE`) does **not** invalidate already-issued signed URLs. |
| **Is Storage RLS evaluated again on each signed URL download?** | **NO.** `storage.objects` `SELECT` RLS is evaluated **only at `createSignedUrl()` creation time**. Subsequent HTTP `GET` downloads using the signed URL bypass Storage RLS and user session checks completely. |
| **What does the 60-second expiry actually guarantee?** | It strictly bounds the maximum exposure window of an already-issued signed URL to `<= 60 seconds` from generation (plus any CDN edge cache if Smart CDN is used — private buckets should disable public/CDN caching). |
| **Is immediate individual signed URL revocation possible?** | **NO.** Supabase Storage provides no `revokeSignedUrl()` API. Early termination requires deleting/moving the object in the bucket or rotating project-wide Storage URL signing keys (affecting all users). |

---

## 2. Offline Cache & Identity Replacement Limitation

- **Honest Offline Limitation Preserved:** Offline IndexedDB / Dexie cached Tenant data and previously downloaded/exported files on a disconnected device **cannot be remotely wiped** by PostgreSQL RLS, session revocation, or Tenant identity replacement (`FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`).
- **Online Re-Sync Mitigation:** When a device reconnects, any request using `auth_user_id_old` fails (`is_permanently_revoked = TRUE` / banned / `auth.sessions` deleted), triggering client-side local sign-out and Dexie Tenant cache purge.
