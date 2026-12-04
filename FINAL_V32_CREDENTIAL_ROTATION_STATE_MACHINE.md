# DPDC Bill Manager 2.0 — v3.2 Credential Rotation State Machine

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.2` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Canonical States (`private.credential_rotation_attempts.state`)

- **`deny_committed`**: `rotation_pending = TRUE` and `active_rotation_generation = G` committed in DB before any Auth call.
- **`auth_request_started`**: Edge Function has recorded intent right before invoking `auth.admin.updateUserById()`.
- **`auth_result_confirmed`**: `updateUserById()` returned synchronous HTTP 200 OK.
- **`auth_result_unknown`**: Edge Function timed out, disconnected, or caught an ambiguous transport/5xx error from GoTrue.
- **`db_completion_pending`**: Confirmed Auth update is entering atomic DB completion RPC.
- **`completed`** *(Terminal)*: Auth + DB + session revocation + invitation rotation all committed; `rotation_pending = FALSE`.
- **`recovery_required`**: Stale/crashed/unknown-outcome attempt locked for explicit Owner recovery (`FINAL_V33_EXTERNAL_AUTH_RECOVERY_SAFETY_CORRECTION.md` — elapsed time never proves remote termination).
- **`superseded`** *(Terminal)*: Replaced by an authorized recovery attempt after drain window.
- **`aborted`** *(Terminal)*: Cleanly aborted pre-Auth (e.g., `must_change_password = FALSE` active multi-property user, or pre-Auth validation failure).

---

## 2. Transition Specification Matrix

| From -> To | Component | Fencing Token | DB Preconditions | Atomic? | External Auth? | Failure Behavior | `rotation_pending` | Owner Gets Cred? | Tenant Access? |
| :--- | :--- | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: |
| `(none) -> deny_committed` | DB RPC #1 | Assigns `G` | `is_property_owner`, `must_change_password = TRUE`, no active attempt | Yes | No | Abort cleanly; no Auth call | **`TRUE`** | No | **DENY** |
| `deny_committed -> aborted` | DB RPC #1 | `G` | `must_change_password = FALSE` or pre-Auth guard fails | Yes | No | No password change; Case A invite if active | `FALSE` (unchanged) | Invite only | Unchanged |
| `deny_committed -> auth_request_started` | DB RPC #1b | CAS `G` | `state = 'deny_committed'`, `rotation_pending = TRUE` | Yes | No | Abort before calling Auth | **`TRUE`** | No | **DENY** |
| `auth_request_started -> auth_result_confirmed` | Edge Fn + DB | CAS `G` | `updateUserById()` returned 200 OK | No (Auth then DB) | **Yes** | If DB write fails -> stays `auth_request_started` / `recovery_required` | **`TRUE`** | No (not yet) | **DENY** |
| `auth_request_started -> auth_result_unknown` | Edge Fn / Watchdog | CAS `G` | Timeout / 5xx / network drop during Auth call | Yes (DB) | **Yes** (uncertain) | Transition to `recovery_required`; block auto-takeover | **`TRUE`** | No | **DENY** |
| `auth_result_confirmed -> db_completion_pending -> completed` | DB RPC #2 | CAS `G` | `rotation_pending = TRUE`, `fencing_token = G` | **Yes** | No | Rollback keeps `rotation_pending = TRUE` & enters `recovery_required` | **`FALSE` (only on commit)** | **Yes (once)** | **Pending invite/setup** |
| `auth_result_unknown -> recovery_required` | Edge Fn / DB | CAS `G` | Any uncertain Auth outcome or stale `auth_request_started` | Yes | No | Remains blocked until explicit recovery | **`TRUE`** | No | **DENY** |
| `recovery_required -> superseded` + new `deny_committed` | Recovery RPC (Owner-authorized) | `G -> G+1` | `is_property_owner`, `is_current_session_valid()` (optional operational rate-limit cooldown only — **never** proof of remote termination) | Yes | No | Rejects unauthorized callers or active rate-limit | **`TRUE`** | No | **DENY** |

---

## 3. Failure Event Handling

| Event | Exact System Behavior |
| :--- | :--- |
| **Edge Function timeout** | Request enters `auth_result_unknown` -> `recovery_required`; `rotation_pending` stays `TRUE`. |
| **Network disconnect** | Same as timeout: `auth_result_unknown` -> `recovery_required`; `rotation_pending = TRUE`. |
| **Lost HTTP response (after `completed`)** | `rotation_pending` is `FALSE`, DB is consistent, Owner never got password. Owner triggers a **new** rotation (`G+1`) cleanly (no `recovery_required` needed). |
| **Auth API success with lost response** | Edge Function did not record `auth_result_confirmed`; treated as `auth_result_unknown` -> `recovery_required`, `rotation_pending = TRUE`. |
| **Auth API failure with uncertain server outcome** | Treated as `auth_result_unknown` -> `recovery_required`, `rotation_pending = TRUE`. |
| **DB transaction failure (RPC #2)** | Full PostgreSQL rollback; `rotation_pending` stays `TRUE`; moves to `recovery_required`. |
| **Duplicate request (`idempotency_key`)** | If `'completed'`, returns `{ status: 'already_completed_rotate_again_if_lost' }`; if active/in-flight, returns `409 Conflict`. |
| **Worker crash / Process restart** | `auth_request_started` row ages into `recovery_required`; `rotation_pending` stays `TRUE` (never auto-cleared). |
| **Recovery worker takeover (`v3.4` Corrected)** | Explicit **Owner-authorized recovery attempt** (not proof that an earlier GoTrue request terminated): supersedes `G`, increments to `G+1`, keeps `rotation_pending = TRUE`, synchronously re-rotates Auth password (`auth_result_confirmed`), and clears `rotation_pending = FALSE` only on atomic `completed` commit. Residual risk of a late GoTrue overwrite remains bounded by `must_change_password = TRUE` (`FINAL_V34_POST_RECOVERY_ACCOUNT_PROTECTION_MATRIX.md`). |
