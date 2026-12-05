# DPDC Bill Manager 2.0 — v4.1 Credential Recovery Reconciliation

**Document Version:** `4.1` (Documentation-Only Reconciliation — Phase B1 NOT Approved)

---

## Authoritative Reconciliation Across All 8 Recovery Cases

*(Supabase Auth Admin API and PostgreSQL are separate services and are **never** described as one atomic transaction. **Zero path clears `rotation_pending = FALSE` without verified completion.**)*

| Case | Authoritative v4.1 Behavior | `rotation_pending` Cleared? | Identity Reused? |
| :--- | :--- | :---: | :---: |
| **1. Confirmed Auth HTTP 200 + clean DB rollback** | DB TX rolled back cleanly; Owner retries synchronous `updateUserById(newPassword2)` + atomic DB RPC #2 commit. | Only after DB RPC #2 commits | Yes (`new_auth_user_id`) |
| **2. Unknown Auth API outcome (`auth_result_unknown`)** | **Mandatory** escalation to fresh Identity Replacement Saga (`new_auth_user_id_2`); never cleared by elapsed time. | Never on old ID | **No** (new ID) |
| **3. Unknown DB TX outcome** | Inspect Saga/session state; if uncertain or `rotation_pending` cleared without delivery -> **mandatory** Identity Replacement (`new_auth_user_id_2`). | Never without proof | **No** (new ID) |
| **4. Same-identity reissue (clean lost response)** | Commits `rotation_pending = TRUE` pre-Auth -> synchronous `updateUserById` (200 OK) -> atomic DB commit. | Only on commit | Yes |
| **5. New Identity Replacement escalation** | `new_auth_user_id` permanently revoked (`is_permanently_revoked = TRUE`, GoTrue banned) -> `new_auth_user_id_2` created & rebound. | Fresh on `new_2` | **No** (`new_2`) |
| **6. Lost temporary credential** | Plaintext never stored; Owner triggers **Lock & Re-Issue** (`rotation_pending = TRUE` pre-Auth). | Only on commit | Yes (if 200 OK) |
| **7. Late Auth mutation** | Can only hit permanently isolated `old_auth_user_id`; `new_auth_user_id` unaffected. | N/A | Isolated |
| **8. Old identity tombstone + new activation** | `old` stays banned + `is_permanently_revoked = TRUE`; `new` activates via verified Gmail + single-use generation-bound `activation_token_hash`. | `FALSE` on `new` | N/A |
