# DPDC Bill Manager 2.0 — v4.1 Remaining Risks & Live Verification Gates

**Document Version:** `4.1` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Live Supabase Verification Gates (NOT PERFORMED)

1. **`auth.users` `SELECT` & `auth.sessions` `DELETE` Privileges:** Confirm `postgres`-owned `SECURITY DEFINER` RPCs execute cleanly on the target Supabase project under `SET search_path = ''`.
2. **Verification Email Provider Path:** Confirm `auth.resend({ type: 'signup' })` vs `auth.admin.generateLink({ type: 'signup' })` + transactional mailer works on `createUser({ email_confirm: false })` and returns `provider_message_id` for `private.identity_replacement_email_dispatches`.
3. **Email Release Under `Secure email change`:** Confirm `updateUserById(old, { email: 'revoked+...@invalid.local', email_confirm: true, ban_duration: '876000h' })` frees `tenantGmail` immediately.
4. **Supavisor Pooling Caller Context:** Confirm `auth.role()` & `SESSION_USER` inside `SECURITY DEFINER` RPCs.
5. **Pre-`006` Read-Only PIM Classification:** Confirm `DUPLICATE_OR_CONFLICT == 0` and `AMBIGUOUS_LEGACY == 0`.

## 2. Preserved Boundaries & Status
- GoTrue lacks conditional password updates / remote cancellation.
- Pre-existing `<= 60s` signed URLs bypass Storage RLS until expiry; disconnected offline Dexie/files cannot be remotely wiped.
- **Tests Executed:** `0` (`T01`–`T292` are all **SPECIFICATION-ONLY — NOT EXECUTED**).
- **Phase B1:** **NOT APPROVED.**
