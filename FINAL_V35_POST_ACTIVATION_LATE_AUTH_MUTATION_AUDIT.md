# DPDC Bill Manager 2.0 — v3.5 Post-Activation Late GoTrue Mutation Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.5` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Exact Post-Activation Failure Scenario

In v3.4, `must_change_password = TRUE` blocked business data *before* activation. However, consider what happens **after** activation if the same `auth.users.id` is reused after an `auth_result_unknown` event:

1. Worker A submits `updateUserById(uid, { password: pw_A })`; remote GoTrue outcome is `auth_result_unknown`.
2. Owner runs recovery; Worker B sets `pw_R`, commits, and clears `rotation_pending = FALSE`.
3. Tenant logs in with `pw_R` and completes `complete-tenant-password-setup`.
4. `must_change_password` becomes **`FALSE`**.
5. Worker A's delayed GoTrue request executes and overwrites `auth.users.encrypted_password` with **`pw_A`**.
6. Someone knowing `pw_A` attempts a fresh login.

### Confirmed Security Finding
- **Can that person obtain a valid session and access Tenant business data?** **YES.**
- **Why every v3.4 gate passes once `must_change_password = FALSE` and `rotation_pending = FALSE`:**
  - **Session creation:** Login with `pw_A` succeeds in GoTrue and creates a brand-new `auth.sessions` row with `created_at >= min_session_created_at`.
  - **`has_completed_password_setup()`:** Sees `must_change_password = FALSE` and `is_current_session_valid() = TRUE` -> returns **`TRUE`**.
  - **`can_access_tenancy()`:** Passes for the Tenant's active/historical tenancies -> returns **`TRUE`**.
  - **Tenant PostgREST RLS & Storage (`dpdc-bill-pdfs`) & Edge Functions:** All authorize the new session cleanly.
  - **`complete-tenant-password-setup`:** Already completed in Step 3 (`must_change_password = FALSE`); furthermore, checking a "current password" during setup is never sufficient protection against a delayed GoTrue overwrite because `pw_A` *becomes* the current password in GoTrue.

---

## 2. Architectural Conclusion

Reusing the **same `auth.users.id`** after an `auth_result_unknown` mutation leaves an unfixable post-activation vulnerability because GoTrue lacks conditional password updates. Therefore, **v3.5 mandates Tenant Identity Replacement (`FINAL_V35_TENANT_IDENTITY_REPLACEMENT_ARCHITECTURE.md`) whenever a pending-activation account enters `auth_result_unknown`**.
