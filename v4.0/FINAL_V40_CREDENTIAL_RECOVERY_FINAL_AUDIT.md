# DPDC Bill Manager 2.0 — v4.0 Credential Recovery Final Audit

**Document Version:** `4.0` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## Re-Audit of Credential Recovery & Identity Replacement Guarantees

*(Supabase Auth Admin API and PostgreSQL are separate services and are **never** described as one atomic transaction.)*

| Scenario / Control | Authoritative v4.0 Rule |
| :--- | :--- |
| **Auth password update HTTP 200 + DB TX rollback** | `rotation_pending` stays `TRUE` (all business data blocked); plaintext password never stored; Owner may retry synchronous `updateUserById()` + DB commit on `new_auth_user_id` (`FINAL_V39_CREDENTIAL_REISSUE_PARTIAL_FAILURE_MATRIX.md`). |
| **Auth API timeout / `auth_result_unknown` or uncertain DB TX** | **Mandatory** escalation to a fresh Identity Replacement Saga (`new_auth_user_id` -> `new_auth_user_id_2`); never clear `rotation_pending` based on elapsed time. |
| **Old identity tombstone & isolation** | `is_permanently_revoked = TRUE`, `rotation_pending = TRUE`, `min_session_created_at = 'infinity'`, `auth.sessions` deleted, GoTrue banned (`876000h`), email renamed (`revoked+<uuid>@invalid.local`), zero memberships/tenancies (`public.users` + `audit_logs` + `bill_results` preserved). |
| **Activation generation & single-use token** | `activation_token_hash` bound to `(new_auth_user_id, saga_id, generation)`, single-use `activation_token_used_at IS NULL` CAS. |
| **Owner recovery on lost response/credential** | Plaintext never stored; Owner triggers **Lock & Re-Issue** (`rotation_pending = TRUE` pre-Auth) -> synchronous `updateUserById()` -> atomic DB commit. |
| **Gmail verification** | `createUser({ email_confirm: false })` does not send email; explicit `resend` / `generateLink` + mailer; server enforces `email_confirmed_at IS NOT NULL`. |
| **Late Auth mutation prevention post-activation** | Eliminated by Identity Replacement (`old_auth_user_id` permanently isolated; late GoTrue call cannot touch `new_auth_user_id`). |
