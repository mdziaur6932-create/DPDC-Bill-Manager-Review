# DPDC Bill Manager 2.0 — v3.9 Remaining Security Gaps & Verification Gates

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Remaining Unresolved Issues & Live Verification Gates

1. **Live Supabase Verification NOT PERFORMED (Deferred to Approved Phase B1):**
   - `postgres`-owned `SECURITY DEFINER` `SELECT` privilege on `auth.users` (`private.find_auth_user_by_saga_correlation`).
   - `auth.resend({ type: 'signup' })` vs `auth.admin.generateLink({ type: 'signup' })` behavior on `createUser({ email_confirm: false })` accounts.
   - Custom SMTP / transactional mailer + Supabase URL `redirect_to` allowlist.
   - `updateUserById(old_auth_user_id, { email, email_confirm: true, ban_duration })` under `Secure email change`.
   - `auth.role()` & `SESSION_USER` inside `SECURITY DEFINER` governance RPCs + `auth.sessions` delete privilege.
2. **Pre-Existing Boundaries Preserved:**
   - External GoTrue lacks conditional password updates / cancellation.
   - Pre-existing 60s signed URLs bypass Storage RLS until expiry.
   - Disconnected offline Dexie/exported files cannot be remotely wiped while offline.
   - Pre-`006` read-only PIM classification must pass (`AMBIGUOUS_LEGACY == 0`, `DUPLICATE_OR_CONFLICT == 0`).
3. **Implementation & Test Execution Status:**
   - **0** tests executed (`T01`–`T254` are all **SPECIFICATION-ONLY — NOT EXECUTED**).
   - **Phase B1 remains NOT APPROVED.**
