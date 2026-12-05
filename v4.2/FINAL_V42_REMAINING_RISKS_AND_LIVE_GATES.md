# DPDC Bill Manager 2.0 — v4.2 Remaining Risks & Live Verification Gates

**Document Version:** `4.2` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Live Supabase Verification Gates (NOT PERFORMED)

1. **`auth.users` `SELECT` & `auth.sessions` `DELETE` Privileges:** Verify `postgres`-owned `SECURITY DEFINER` RPCs execute cleanly under `SET search_path = ''`.
2. **Email Verification Provider & Webhook Signing:** Verify `auth.resend({ type: 'signup' })` vs `generateLink({ type: 'signup' })` + transactional mailer (`provider_message_id` + HMAC webhook signature).
3. **Email Release Under `Secure email change`:** Verify `updateUserById(old, { email: 'revoked+...@invalid.local', email_confirm: true, ban_duration: '876000h' })` frees `tenantGmail` immediately.
4. **Supavisor Pooling Caller Context:** Verify `auth.role()` & `SESSION_USER` inside `SECURITY DEFINER` RPCs.
5. **Pre-`006` Read-Only PIM Classification:** Confirm `DUPLICATE_OR_CONFLICT == 0` and `AMBIGUOUS_LEGACY == 0`.

## 2. Preserved Boundaries & Status
- GoTrue lacks conditional password updates / remote cancellation; `provider_delivered` does not prove Inbox placement or user read.
- Pre-existing `<= 60s` signed URLs bypass Storage RLS until expiry; disconnected offline Dexie/files cannot be remotely wiped.
- **Tests Executed:** `0` (`T01`–`T312` are all **SPECIFICATION-ONLY — NOT EXECUTED**).
- **Phase B1:** **NOT APPROVED.**
