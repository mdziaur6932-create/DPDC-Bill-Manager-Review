# DPDC Bill Manager 2.0 — v4.0 Remaining Risks & Live Verification Gates

**Document Version:** `4.0` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Live Supabase Verification Requirements (NOT PERFORMED)

All items below require execution against an isolated/staging Supabase project **after** Phase B1 is explicitly approved:
1. **`auth.users` Read Privilege:** Verify `postgres`-owned `SECURITY DEFINER` RPC (`private.find_auth_user_by_saga_correlation`) can `SELECT` from `auth.users` under `SET search_path = ''`.
2. **`auth.sessions` Delete Privilege:** Verify `postgres`-owned `SECURITY DEFINER` RPC can `DELETE FROM auth.sessions WHERE user_id = ...`.
3. **Email Verification Dispatch:** Verify `auth.resend({ type: 'signup' })` vs `auth.admin.generateLink({ type: 'signup' })` on a user created with `auth.admin.createUser({ email_confirm: false })`, plus Custom SMTP & `redirect_to` allowlist.
4. **Email Release Under `Secure email change`:** Verify `auth.admin.updateUserById(old, { email: 'revoked+...@invalid.local', email_confirm: true, ban_duration: '876000h' })` immediately frees `tenantGmail` for `createUser()`.
5. **Governance Caller Context:** Verify `auth.role()` and `SESSION_USER` under Supavisor transaction pooling (`service_role` Edge Function) vs direct DBA migration runner (`postgres`).
6. **Pre-`006` PIM Classification Counts:** Run the read-only 10-priority classification query and confirm `DUPLICATE_OR_CONFLICT == 0` and `AMBIGUOUS_LEGACY == 0`.

---

## 2. Accepted Architectural & Provider Boundaries

- External Supabase Auth (GoTrue) provides no conditional `If-Match` password update or remote request cancellation.
- Pre-existing `<= 60s` Storage signed URLs bypass Storage RLS until expiry.
- Disconnected offline Dexie/IndexedDB caches and exported local files cannot be remotely wiped while a device is offline.
- **Test Status:** `0` tests executed (`T01`–`T272` are **SPECIFICATION-ONLY — NOT EXECUTED**).
- **Phase B1 Status:** **NOT APPROVED.**
