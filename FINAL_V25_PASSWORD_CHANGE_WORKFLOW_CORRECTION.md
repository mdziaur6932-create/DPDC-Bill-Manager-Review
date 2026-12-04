# DPDC Bill Manager 2.0 — v2.5 Password Change Workflow Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.5` (Supersedes v2.4 Section 2 sequence)

---

## 1. Corrected Atomic / Safely Staged Sequence (`complete-first-login-password-change`)

```text
Tenant Client -> Edge Function (Bearer old_temp_jwt + { current_temporary_password, new_password })
  1. Validate old_temp_jwt -> auth.uid() & verified email; acquire per-user lock (SELECT ... FOR UPDATE on private.tenant_login_aliases) and verify must_change_password = TRUE (rejects concurrent duplicate requests cleanly)
  2. Verify current_temporary_password via anonClient.auth.signInWithPassword({ email, password: current_temporary_password })
     (Note: temporarily signs in to prove password knowledge; if invalid -> return 401; nothing mutated)
  3. Update Auth password: adminClient.auth.admin.updateUserById(auth.uid(), { password: new_password })
     (If fails -> abort; must_change_password remains TRUE)
  4. Issue fresh post-change session: anonClient.auth.signInWithPassword({ email, password: new_password })
     -> yields new_session (with new_session_id from JWT / auth.sessions)
  5. Look up new_session.created_at in auth.sessions (via service_role) and run ONE atomic DB transaction:
     ├── UPSERT private.user_session_controls SET min_session_created_at = new_session.created_at
     ├── UPDATE private.tenant_login_aliases SET must_change_password = FALSE, temp_password_expires_at = NULL
     └── INSERT public.audit_logs (action = 'auth.first_login_password_changed'; zero secrets logged)
  6. Best-effort session cleanup: revoke all OTHER auth.sessions (where id <> new_session_id) via signOut({ scope: 'others' })
  7. Return { session: new_session } -> Client purges pre-change local Dexie cache -> stores new_session -> RLS unlocks
```

---

## 2. Failure, Network Drop & Retry Recovery

| Failure Point | System State | Recovery Behavior |
| :--- | :--- | :--- |
| **Fails at Step 2 or 3** | Password unchanged; `must_change_password = TRUE`. | Safe retry with temporary password. |
| **Fails at Step 4 or 5** (Auth password updated, DB transaction not committed) | Auth password is now `new_password`; `must_change_password` is still `TRUE` (all Tenant data remains **blocked**). | Client retries or logs in with `new_password` (Method A or Method B) → still routed to `ForcePasswordChangeScreen` / idempotent completion endpoint. |
| **Network drops after Step 5** (Client never receives `new_session`) | `min_session_created_at` is updated, `must_change_password = FALSE`, **old temp JWT is permanently blocked**. | Tenant simply signs in normally via Method A (`User ID + new_password`) or Method B (`Gmail + new_password`) — gets a fresh session with `created_at > min_session_created_at`! Zero lockout. |
| **Step 6 (`signOut({ scope: 'others' })`) fails** | Old `auth.sessions` row still exists, **but `s.created_at < min_session_created_at` blocks every old Access JWT at RLS immediately**. | Zero security exposure; old tokens fail RLS until natural `exp`. |

---

## 3. Mandatory v2.5 Implementation Test Cases (`T28`–`T36`)

| ID | Test Case | Expected Result |
| :---: | :--- | :--- |
| **T28** | **Old JWT After Password Change** | Pre-change Access JWT sent directly to PostgREST `bill_results` returns 0 rows / denied immediately after Step 5. |
| **T29** | **Old JWT After Refresh-Token Revocation** | Even if an old JWT is used before `exp` after `signOut({ scope: 'others' })`, `is_current_session_valid()` rejects it. |
| **T30** | **New Session Authorization** | `new_session` returned in Step 7 passes `is_current_session_valid()` and `has_completed_password_setup()`, returning own Tenant data. |
| **T31** | **Two Simultaneous Sessions During Password Change** | Session A completes password change; Session B (old temp session) is immediately blocked from Tenant data on next request. |
| **T32** | **Network Failure After Auth Password Update** | Tenant logs in again with `new_password` via Method A or B; recovers cleanly without lockout; old temp JWT remains blocked. |
| **T33** | **Failure During Session Revocation** | Simulate Step 6 `signOut` failure; verify old JWT is still blocked by `min_session_created_at` in RLS. |
| **T34** | **Retry After Partial Completion** | Re-running password completion after Step 3–4 failure is idempotent and does not corrupt `private.user_session_controls`. |
| **T35** | **Global vs Property-Scoped Suspension** | Global suspension sets `min_session_created_at = NOW()` + bans user (old JWTs blocked everywhere); Property-scoped suspension blocks only Property 1. |
| **T36** | **Owner & Multi-Property Role Isolation** | `is_current_session_valid()` protects Owner password changes without breaking Owner/Tenant roles on unrelated properties. |
