# DPDC Bill Manager 2.0 — v2.7 `auth_policy_config` Fail-Closed Sync & Validation

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.7` (Documentation-Only Specification)

---

## 1. Fail-Closed Singleton Schema (`private.auth_policy_config`)

To distinguish **intentionally disabled** timeouts from a **missing, stale, or unverified** configuration row, `private.auth_policy_config` uses explicit mode flags + verification metadata:

| Column | Type & Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE)` | Enforces singleton row |
| `is_verified` | `BOOLEAN NOT NULL DEFAULT FALSE` | Must be `TRUE` for `is_current_session_valid()` to pass |
| `timebox_mode` | `TEXT NOT NULL CHECK (timebox_mode IN ('disabled', 'enforced'))` | Distinguishes intentional disable from missing value |
| `max_session_lifetime` | `INTERVAL` + `CHECK ((timebox_mode='disabled' AND max_session_lifetime IS NULL) OR (timebox_mode='enforced' AND max_session_lifetime > INTERVAL '0 seconds'))` | Mirrored GoTrue timebox |
| `inactivity_mode` | `TEXT NOT NULL CHECK (inactivity_mode IN ('disabled', 'enforced'))` | Distinguishes intentional disable from missing value |
| `inactivity_timeout` | `INTERVAL` + `CHECK ((inactivity_mode='disabled' AND inactivity_timeout IS NULL) OR (inactivity_mode='enforced' AND inactivity_timeout > INTERVAL '0 seconds'))` | Mirrored GoTrue inactivity limit |
| `config_version` | `INTEGER NOT NULL DEFAULT 1` | Monotonic config version |
| `config_checksum` | `TEXT NOT NULL` | SHA-256 checksum of `(timebox_mode, max_session_lifetime, inactivity_mode, inactivity_timeout)` |
| `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()` | Last verified sync timestamp |

---

## 2. Fail-Closed Evaluation Rules in `public.is_current_session_valid()`

1. `SELECT * INTO v_cfg FROM private.auth_policy_config WHERE id = TRUE;`
2. **Missing / Unverified / Stale Row (`v2.9`):** `IF NOT FOUND OR v_cfg.is_verified IS NOT TRUE OR v_cfg.last_verified_at IS NULL OR v_cfg.max_verification_age IS NULL OR (v_cfg.last_verified_at + v_cfg.max_verification_age) < pg_catalog.now() THEN RETURN FALSE; END IF;` — missing, unverified, or stale configuration **fails CLOSED**.
3. **Timebox Check:** If `v_cfg.timebox_mode = 'enforced'`, require `(s.created_at + v_cfg.max_session_lifetime) > pg_catalog.now()`.
4. **Inactivity Check:** If `v_cfg.inactivity_mode = 'enforced'`, require `(COALESCE(s.refreshed_at, s.created_at) + v_cfg.inactivity_timeout) > pg_catalog.now()`. *(Corrected in `v2.8` from `pg_catalog.coalesce` to valid `COALESCE` per `FINAL_V28_POSTGRESQL_SQL_SYNTAX_AUDIT.md`.)*

---

## 3. Dashboard Sync & Deployment/CI Verification Gate
- **Honest Limitation:** Supabase GoTrue does not automatically push Dashboard Auth settings into PostgreSQL, and a checksum stored in Postgres does not by itself prove Dashboard parity.
- **Sync & Verification Workflow (`v2.8`):** See `FINAL_V28_AUTH_POLICY_CONFIG_INTEGRITY.md` for the 7-step unverify-before-change procedure using `GET /v1/projects/{ref}/config/auth` (`sessions_timebox`, `sessions_inactivity_timeout`) and scheduled drift reconciliation. If sync fails, `is_verified` stays `FALSE` (fail-closed).
