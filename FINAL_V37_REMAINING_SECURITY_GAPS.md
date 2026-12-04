# DPDC Bill Manager 2.0 — v3.7 Remaining Security Gaps & Phase B1 Gates

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.7` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Unresolved Provider Behavior Requiring Phase B1 Live Verification

1. **`auth.resend({ type: 'signup' })` vs `auth.admin.generateLink({ type: 'signup' })` on Pre-Created User:**
   - Must verify on the target Supabase project whether `auth.resend` and/or `generateLink({ type: 'signup' })` works cleanly on a user created via `auth.admin.createUser({ email_confirm: false })` without creating a duplicate user or failing password/template requirements.
2. **Custom SMTP Configuration:**
   - Supabase built-in SMTP is rate-limited and restricted to project team members; production Gmail delivery requires Custom SMTP or a server-side transactional mailer (Resend/Postmark) paired with `generateLink`.
3. **`updateUserById(old, { email, email_confirm: true, ban_duration })` With `Secure email change`:**
   - Must verify in Phase B1 that `tenantGmail` is released immediately for `createUser()` on the target project's Auth configuration.
4. **`SECURITY DEFINER` Read Access to `auth.users` (`find_auth_user_by_saga_correlation`):**
   - Must verify `postgres` privilege to query `auth.users` inside `private.find_auth_user_by_saga_correlation`.
5. **Pre-Existing Unchanged Boundaries:**
   - Signed URL 60s bearer window (`FINAL_V35_SIGNED_URL_REVOCATION_AND_OFFLINE_CACHE_AUDIT.md`) and disconnected offline Dexie/file limitations (`FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`).
   - All specification-only tests `T01`–`T220` remain **NOT EXECUTED**; Phase B1 remains **NOT APPROVED**.
