# DPDC Bill Manager 2.0 — v2.9 Temporary Credential Retry & Recovery

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.9` (Documentation-Only Specification)

---

## 1. Correction of v2.8 Lost-Response Retry Claim

- **v2.8 Defect:** Claimed a lost-response retry could "reissue temporary credentials" without specifying how, given that plaintext temporary passwords are never stored.
- **v2.9 Rule:** Plaintext temporary passwords are **NEVER** stored and **CANNOT** be recovered after the one-time display. A lost-response retry **must rotate** to a brand-new temporary password (for `pending_activation` accounts) or reissue only the invitation link (for already-active multi-property users).

---

## 2. Idempotent Retry & Credential Rotation Workflow

1. **Row-Level Concurrency Lock:** `provision-tenant-account` acquires `SELECT ... FOR UPDATE` on `public.tenancies` (for `(property_id, unit_id)`) and `private.tenant_login_aliases` (for `auth_user_id`), ensuring concurrent retries cannot create two valid temporary credentials.
2. **Case A — Existing Active Canonical Account (`must_change_password = FALSE`, e.g., active on Property 2):**
   - **NEVER** generates or overwrites the user's permanent password.
   - Cancels any prior `'pending'` `tenant_invitations` for `(property_id, unit_id)` (`status = 'cancelled'`), creates a new `SHA-256(new_raw_token)` invitation (7-day expiry), and logs `provisioning.invitation_reissued`.
3. **Case B — `pending_activation` Account (`must_change_password = TRUE`, Lost-Response Retry):**
   - Generates a **new** cryptographically random temporary password (`newTempPassword`).
   - Calls `auth.admin.updateUserById(auth_user_id, { password: newTempPassword })` — **immediately invalidating the old temporary password**.
   - Executes the atomic DB rotation RPC (`SECURITY DEFINER`): updates `private.tenant_login_aliases` (`temp_password_expires_at = pg_catalog.now() + INTERVAL '72 hours'`), sets `private.user_session_controls.min_session_created_at = pg_catalog.now()`, revokes all sessions server-side via `DELETE FROM auth.sessions WHERE user_id = auth_user_id` *(note: `supabase.auth.admin` has no `admin.signOut(userId)`)*, cancels prior `'pending'` `tenant_invitations`, inserts a new `SHA-256(new_raw_token)` invitation (7-day expiry), and logs `provisioning.credential_reissued` (zero secrets logged). See `FINAL_V30_CREDENTIAL_ROTATION_SAGA_AND_RECOVERY.md` for the full Saga state machine and partial-failure recovery.
   - Displays `newTempPassword` **once** to the Owner.
