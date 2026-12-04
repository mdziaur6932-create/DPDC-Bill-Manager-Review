# DPDC Bill Manager 2.0 — v3.2 Security Test Matrix (`T131`–`T149`)

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.2` (**SPECIFICATION-ONLY** — Phase B1 NOT Approved; **0** Tests Executed)

> **Status Notice:** Every test case `T131`–`T149` below is **SPECIFICATION-ONLY** and has **not** been executed.

---

## v3.2 Security Test Cases (`T131`–`T149`)

| Test ID | Category | Scenario & Precondition | Expected Result (**SPECIFICATION-ONLY**) |
| :--- | :--- | :--- | :--- |
| **T131** | External Auth Race | Delayed Auth API request from Worker A arrives after newer generation completes | Documented provider limitation: GoTrue has no fencing; no automatic `rotation_pending` clear while `auth_result_unknown`, and `must_change_password = TRUE` blocks all Tenant business data (`FINAL_V34_POST_RECOVERY_ACCOUNT_PROTECTION_MATRIX.md`). |
| **T132** | External Auth Race | Old worker overwrites new password in GoTrue | Stale worker DB CAS fails; `must_change_password = TRUE` keeps business data blocked until Owner runs explicit recovery (`Lock & Re-Issue`). |
| **T133** | Fail-Closed State | Auth request enters `auth_result_unknown` (timeout/disconnect) | Attempt transitions to `recovery_required`; `rotation_pending` remains **`TRUE`** persistently. |
| **T134** | Recovery Guard | Background timer or worker attempts to unblock based solely on elapsed time (e.g., 120s) | Rejected (`409 Conflict` / policy deny); elapsed time never proves remote GoTrue termination or clears `rotation_pending` (`FINAL_V33_EXTERNAL_AUTH_RECOVERY_SAFETY_CORRECTION.md`). |
| **T135** | State Machine | Auth request returns HTTP 200 OK synchronously (`auth_result_confirmed`) | Transitions `auth_request_started -> auth_result_confirmed -> db_completion_pending -> completed`; `rotation_pending` cleared only on commit. |
| **T136** | State Machine | Auth request fails with uncertain 5xx / transport error (`auth_result_unknown`) | Enters `recovery_required`; `rotation_pending` stays `TRUE`; zero credential delivered. |
| **T137** | Lost Response | DB RPC #2 commits `completed` (`rotation_pending = FALSE`), HTTP response lost | Owner triggers clean new rotation (`G+1`) without needing `recovery_required`. |
| **T138** | Worker Restart | Edge Function restarts while attempt is in `auth_request_started` | Attempt ages into `recovery_required`; `rotation_pending` remains `TRUE`. |
| **T139** | Serialization | Second rotation submitted while first is `deny_committed` / `auth_request_started` / `recovery_required` | Blocked by partial unique index on active states; returns `409 Conflict`. |
| **T140** | Timeout Delay | Auth API HTTP timeout on Edge Function while GoTrue still processes remotely (`v3.4` updated) | Edge Function records `auth_result_unknown` -> `recovery_required` (`rotation_pending = TRUE`); any cooldown is operational rate-limit only and does **not** prove remote termination. |
| **T141** | Mismatch Recovery | Suspected credential mismatch after uncertain/delayed Auth call (`v3.4` updated) | Owner triggers explicit `recover-credential-rotation` (`rotation_pending = TRUE` pre-Auth -> synchronous `updateUserById()` -> revoke sessions -> rotate invite -> clear `rotation_pending` on commit); residual late-write risk remains bounded by `must_change_password = TRUE`. |
| **T142** | Final Reissue | Explicit Owner recovery completes after `recovery_required` (`v3.4` updated) | `auth_result_confirmed` + fenced DB commit sets `rotation_pending = FALSE` and delivers `tempPassword_R` once (without claiming absolute external GoTrue consistency). |
| **T143** | Governance Identity | `SECURITY DEFINER` governance proc checks `current_user` vs `auth.role()` / `session_user` | Relies on `auth.role() = 'service_role'` or `session_user IN ('postgres','supabase_admin')`, **never** `current_user = 'postgres'`. |
| **T144** | Governance Path | Direct migration runner (`session_user = 'postgres'`, `auth.role() IS NULL`) runs governance proc | Permitted and audited as `execution_role = 'postgres'`. |
| **T145** | Governance AuthZ | Edge Function (`service_role`) updates `max_verification_age`; `authenticated` client attempts same | `service_role` succeeds; `authenticated` rejected by `REVOKE ALL` + `auth.role()` guard. |
| **T146** | PIM Classification | Read-only pre-`006` classification finds Tenant/Manager/Orphan/Ambiguous rows | Categorizes into exception report; excludes non-Owners; prohibits silent promotion. |
| **T147** | PIM Count Check | Pre-`006` classification sum != `COUNT(*) FROM public.users` or `DUPLICATE_OR_CONFLICT > 0` | `006` pre-check fails safely (`RAISE EXCEPTION`) and aborts backfill. |
| **T148** | Storage `WITH CHECK` | `dpdc_owner_vault_storage_update` tested with folder move / non-owner `auth.uid()` | Rejected by explicit `WITH CHECK` (`is_active_owner()` + `is_current_session_valid()` + `[1] = auth.uid()`). |
| **T149** | Recharge Visibility | Tenant attempts `SELECT` on `public.recharges` | **DENIED** (Owner / scoped Manager only). |
