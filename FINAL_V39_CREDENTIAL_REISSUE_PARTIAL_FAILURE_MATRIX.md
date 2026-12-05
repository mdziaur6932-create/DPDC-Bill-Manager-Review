# DPDC Bill Manager 2.0 — v3.9 Credential Reissue Partial-Failure Matrix

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Auditing "Auth HTTP 200 Followed by DB Failure"

Scenario:
1. `rotation_pending = TRUE` is committed.
2. `auth.admin.updateUserById(new_auth_user_id, { password: newPassword })` returns **HTTP 200 OK**.
3. The subsequent PostgreSQL completion transaction **fails** (or its outcome is uncertain).

### Mandatory Security Conclusions
- **Is HTTP 200 + failed DB TX an atomic success?** **NO.**
- **Does `rotation_pending` remain `TRUE`?** **YES.** Because the DB completion TX rolled back, `rotation_pending` remains `TRUE` and `new_auth_user_id` remains **100% blocked** from all business data (`is_current_session_valid()` = `FALSE`).
- **How do we know Auth password state without storing plaintext?** Plaintext `newPassword` is **never** stored anywhere. Because `updateUserById()` returned synchronous HTTP 200, GoTrue has `newPassword` (which the Owner never received), while PostgreSQL still holds the prior `activation_token_hash` and `min_session_created_at`.
- **Can `new_auth_user_id` be safely reused after confirmed HTTP 200?** **Yes, ONLY if** the failure was strictly a confirmed DB rollback after a synchronous HTTP 200 (zero `auth_result_unknown`): Owner runs **Re-Issue Temporary Credential**, keeping `rotation_pending = TRUE`, incrementing `active_rotation_generation`, calling `updateUserById(new_auth_user_id, { password: newPassword2 })` synchronously (`200 OK`), and committing DB RPC #2 (revoking `auth.sessions`, bumping `min_session_created_at`, rotating `tenant_invitations` + `activation_token_hash`, clearing `rotation_pending = FALSE`, delivering `newPassword2` once).
- **When is a fresh Identity Replacement Saga mandatory?** If **either** `updateUserById()` had an uncertain outcome (`auth_result_unknown`) **or** the DB completion TX outcome itself is uncertain (e.g., connection drop where DB may have cleared `rotation_pending = FALSE` without delivering `newPassword`), **escalate to a fresh Identity Replacement Saga (`new_auth_user_id` -> `new_auth_user_id_2`)**.

---

## 2. Complete Partial-Failure Matrix

| Failure Case | `rotation_pending` | Business Data Blocked? | Auth Password State | Safe Recovery Path | Escalate to New Identity? |
| :--- | :---: | :---: | :--- | :--- | :---: |
| **1. `updateUserById` returns 200 OK, DB RPC #2 fails cleanly (rollback)** | **`TRUE`** | **Yes (100%)** | `newPassword` active in GoTrue (unshared) | Re-run fenced synchronous `updateUserById(newPassword2)` + DB RPC #2 commit. | Optional (reuse safe here) |
| **2. `updateUserById` returns 200 OK, DB RPC #2 outcome uncertain (timeout)** | Unknown (`TRUE` or `FALSE`) | `must_change_password = TRUE` blocks business data | `newPassword` active in GoTrue (unshared) | Inspect Saga/session state; if uncertain or `rotation_pending` cleared without delivery -> **new Identity Replacement Saga** (`new_auth_user_id_2`). | **Yes (Mandatory if uncertain)** |
| **3. `updateUserById` times out (`auth_result_unknown`)** | **`TRUE`** | **Yes (100%)** | Unknown | **Mandatory** fresh Identity Replacement Saga (`new_auth_user_id_2`). | **Yes (Mandatory)** |
| **4. DB RPC #2 commits (`rotation_pending = FALSE`), HTTP response lost** | `FALSE` | `must_change_password = TRUE` blocks business data | `newPassword` active in GoTrue (unshared) | Owner runs **Lock & Re-Issue** (`rotation_pending = TRUE` pre-Auth -> synchronous `updateUserById(newPassword2)` -> DB commit). | Only if step 4's Auth call times out |
