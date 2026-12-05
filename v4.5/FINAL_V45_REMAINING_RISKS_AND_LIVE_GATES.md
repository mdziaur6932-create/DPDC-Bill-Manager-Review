# DPDC Bill Manager 2.0 — v4.5 Remaining Risks & Live Verification Gates

**Document Version:** `4.5` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Unresolved Live Verification Gates (NOT PERFORMED)

1. **`auth.users` `SELECT` & `auth.sessions` `DELETE` Privileges:** Verify `postgres`-owned `SECURITY DEFINER` RPCs execute cleanly under `SET search_path = ''`.
2. **Email Provider & Deno Webhook Contract (`LIVE VERIFICATION REQUIRED`):** Verify `auth.resend({ type: 'signup' })` vs `generateLink({ type: 'signup' })`, provider-specific webhook headers/signing string, `crypto.subtle.verify()` against live provider payloads, and provider idempotency-key support.
3. **Email Release Under `Secure email change`:** Verify `updateUserById(old, { email: 'revoked+...@invalid.local', email_confirm: true, ban_duration: '876000h' })` frees `tenantGmail` immediately.
4. **Supavisor Pooling & Target PostgreSQL Version:** Verify `auth.role()`, `SESSION_USER`, and exact `pg_get_expr` deparse output on the target Supabase PostgreSQL version (15–17).
5. **Pre-`006` Read-Only PIM Classification:** Confirm `DUPLICATE_OR_CONFLICT == 0` and `AMBIGUOUS_LEGACY == 0`.

## 2. Preserved Boundaries & Approval Status
- GoTrue lacks conditional password updates / remote cancellation; `provider_delivered` proves SMTP handoff only; `<= 60s` signed URLs bypass RLS until expiry; disconnected offline Dexie/files cannot be remotely wiped.
- **Tests Executed:** `0` (`T01`–`T366` are all **SPECIFICATION-ONLY — NOT EXECUTED**).
- **Phase B1:** **NOT APPROVED.**

## 3. Actions Requiring Explicit Owner Authorization Before Phase B1
1. Sign off on `v4.5` documentation package (`v4.5/FINAL_V45_PHASE_B1_APPROVAL_CHECKLIST.md`).
2. Authorize pre-`006` read-only PIM classification & Dexie JSON backup rehearsal.
3. Authorize isolated staging execution of the live Supabase & email-provider verification gates above.
