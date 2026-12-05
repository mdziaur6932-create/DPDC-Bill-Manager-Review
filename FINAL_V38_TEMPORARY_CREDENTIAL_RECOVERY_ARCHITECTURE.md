# DPDC Bill Manager 2.0 — v3.8 Temporary Credential Recovery Architecture

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.8` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Lost-Response Credential Recovery After DB Rebind (`new_auth_user_id`)

Scenario: `database_rebind_completed` succeeded, `new_auth_user_id` exists, Edge Function response is lost, and Owner never received `tempPassword_New`.

### Hardened v3.8 Recovery Rules
1. **Plaintext Never Stored, Stale Password Never Sent:** `tempPassword_New` existed only in Edge Function memory and cannot be recovered.
2. **Pre-Auth Lock Before Reissue:** Owner triggers **Re-Issue Temporary Credential on Replacement Identity**, which first commits `rotation_pending = TRUE` and increments `active_rotation_generation` on `new_auth_user_id` (`FOR UPDATE`, zero second Auth identity).
3. **Synchronous `updateUserById()` Check:**
   - **If `updateUserById(new_auth_user_id, { password: tempPassword_New2 })` returns HTTP 200 OK synchronously:** Execute atomic DB commit (`min_session_created_at = pg_catalog.now()`, `DELETE FROM auth.sessions WHERE user_id = new_auth_user_id`, rotate `tenant_invitations` + generation-bound `activation_token_hash`, clear `rotation_pending = FALSE`) and deliver `tempPassword_New2` once. If that DB TX fails cleanly (rollback), `rotation_pending` stays `TRUE` and Owner may retry synchronously; if DB outcome is uncertain, escalate to fresh Identity Replacement (`FINAL_V39_CREDENTIAL_REISSUE_PARTIAL_FAILURE_MATRIX.md`).
   - **If `updateUserById()` times out / `auth_result_unknown`:** Because reusing `new_auth_user_id` after an uncertain GoTrue mutation would re-introduce the v3.5 post-activation late-overwrite risk, **do NOT clear `rotation_pending` or reuse `new_auth_user_id`** — escalate to a fresh Identity Replacement Saga (`new_auth_user_id` permanently revoked -> `new_auth_user_id_2`), guaranteeing zero post-activation late-mutation exposure.

---

## 2. Safer Onboarding Recommendation (Eliminating Owner-Relayed Plaintext Passwords)

To eliminate lost-response temporary-password recovery friction entirely, Phase B1+ may optionally adopt **Passwordless-First Activation**: `new_auth_user_id` is created with a high-entropy unshared random secret in memory, and the Tenant sets their permanent password **directly** via verified Gmail link + generation-bound `activation_token_hash` (never requiring the Owner to relay a temporary password).
