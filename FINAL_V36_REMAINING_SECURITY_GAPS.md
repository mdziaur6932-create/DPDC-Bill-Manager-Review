# DPDC Bill Manager 2.0 — v3.6 Remaining Security Gaps & Phase B1 Verification Gates

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.6` *(Updated in `v3.7` by `FINAL_V37_REMAINING_SECURITY_GAPS.md` — Phase B1 NOT Approved)*

---

## 1. Remaining Residual Risks & Phase B1 Verification Gates

1. **Live Supabase GoTrue Email-Release Behavior (Requires Phase B1 Verification):**
   - Must verify on the target Supabase project that `auth.admin.updateUserById(old_auth_user_id, { email: 'revoked+...@invalid.local', email_confirm: true, ban_duration: '876000h' })` immediately frees `tenantGmail` for `auth.admin.createUser({ email: tenantGmail, ... })` without triggering email-change confirmation blocks or unique-index conflicts.
2. **Signed URL 60-Second Bearer Window & Offline Device Cache:**
   - Pre-existing `<= 60s` signed URLs bypass Storage RLS until expiry, and disconnected offline Dexie/exported files cannot be remotely wiped until reconnect.
3. **Auth Admin `listUsers` / Lookup Pagination on Timeout Recovery:**
   - In Scenario G (timeout during `createUser`), Phase B1 Edge Function recovery must look up `tenantGmail` reliably (via `auth.users` SQL lookup in `SECURITY DEFINER` RPC or Auth Admin API) before deciding whether to reuse `new_auth_user_id` or call `createUser`.
4. **Pre-B1 Approval Gate:**
   - All `006`/`007` DDL and all specification-only tests `T01`–`T202` remain **unimplemented and unexecuted** until Owner approves Phase B1.
