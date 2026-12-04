# DPDC Bill Manager 2.0 — v3.8 Remaining Security Gaps & Phase B1 Verification Gates

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.8` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Provider Behavior Requiring Live Phase B1 Verification

1. **`auth.resend({ type: 'signup' })` vs `auth.admin.generateLink({ type: 'signup' })` on `createUser({ email_confirm: false })`:**
   - Live test required on the target Supabase project to confirm which method works cleanly without creating a second Auth user or altering password state.
2. **Custom SMTP / Transactional Mailer & Redirect Allowlist:**
   - Built-in Supabase SMTP is dev-only; production verification requires Custom SMTP or Resend/Postmark + allowlisted `redirect_to`.
3. **`private.find_auth_user_by_saga_correlation()` `auth.users` Read Privilege:**
   - Live verification required on the target Supabase project that `postgres`-owned `SECURITY DEFINER` RPC can `SELECT` from `auth.users` cleanly under `SET search_path = ''`.
4. **`updateUserById(old_auth_user_id, { email, email_confirm: true, ban_duration })`:**
   - Live verification required under target project's `Secure email change` setting.
5. **Pre-Existing Boundaries & Approval Gate:**
   - Signed URL 60s bearer window (`FINAL_V35_SIGNED_URL_REVOCATION_AND_OFFLINE_CACHE_AUDIT.md`) and disconnected offline Dexie/file limitations (`FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`).
   - All specification-only tests `T01`–`T236` remain **NOT EXECUTED**; **Phase B1 remains NOT APPROVED**.
