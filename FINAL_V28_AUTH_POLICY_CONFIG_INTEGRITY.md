# DPDC Bill Manager 2.0 — v2.8 `auth_policy_config` Integrity & Synchronization

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.8` (Documentation-Only Specification)

---

## 1. Authoritative Source & Limitations

- **Authoritative Source of Live Auth Settings:** Supabase Management API `GET /v1/projects/{ref}/config/auth` (fields: `sessions_timebox` in seconds, `0` = disabled; `sessions_inactivity_timeout` in seconds, `0` = disabled; `jwt_exp`).
- **`supabase/config.toml`:** Local/CI deployment configuration only — **NOT** authoritative if an admin manually edits settings in the Supabase Dashboard.
- **Honest Limitation:** A checksum stored inside PostgreSQL (`private.auth_policy_config.config_checksum`) **cannot by itself prove parity with live Dashboard settings**; parity is proven only when an external trusted verifier (CI/admin sync job) reads `GET /v1/projects/{ref}/config/auth` and compares it against PostgreSQL.

---

## 2. Controlled 7-Step Configuration Change Procedure

1. **Pre-Change Unverify:** Set `private.auth_policy_config.is_verified = FALSE` (blocks sensitive Tenant/Owner access during transition).
2. **Apply Auth Change:** Update Supabase Auth settings via Dashboard or `PATCH /v1/projects/{ref}/config/auth`.
3. **Read Back Authoritative Live Settings:** Call `GET /v1/projects/{ref}/config/auth` and parse live `sessions_timebox` and `sessions_inactivity_timeout`.
4. **Compute & Compare SHA-256 Checksum:** Compute canonical SHA-256 checksum of `(timebox_mode, max_session_lifetime, inactivity_mode, inactivity_timeout)`.
5. **Update PostgreSQL Mirror:** Increment `config_version = config_version + 1`, update timeout columns, `config_checksum`, and `updated_at = pg_catalog.now()`.
6. **Mark Verified Only After Parity:** Set `is_verified = TRUE` only after read-back checksum matches `GET /v1/projects/{ref}/config/auth`.
7. **Post-Change Smoke Check:** Verify `is_current_session_valid()` passes for an active test session before re-enabling traffic.

---

## 3. Manual Dashboard Drift Detection & Failed Sync Response

- **Periodic Reconciliation Job (Scheduled CI / Admin Cron) *(v2.9 Freshness Gate)*:** Periodically calls `GET /v1/projects/{ref}/config/auth`, computes the live checksum, and compares it with `private.auth_policy_config.config_checksum`. Per `FINAL_V29_AUTH_CONFIG_FRESHNESS_AND_DRIFT_CONTROL.md`, `is_current_session_valid()` also enforces `(last_verified_at + max_verification_age) >= pg_catalog.now()`, so any missed sync, API outage, or stale `updated_at` fails CLOSED even if `is_verified` remained `TRUE`.
- **Drift / Unauthorized Change / Sync Failure:** If live Dashboard settings differ from `private.auth_policy_config`, or if synchronization fails/is interrupted halfway, the job immediately sets `is_verified = FALSE` and alerts the Owner — failing **CLOSED** (`is_current_session_valid()` returns `FALSE`) until verified reconciliation succeeds.
- **Configuration Rollback:** Roll back Auth settings via `PATCH /v1/projects/{ref}/config/auth` and execute Steps 1–7 (never decrementing `config_version`; always incrementing monotonically for auditability).
