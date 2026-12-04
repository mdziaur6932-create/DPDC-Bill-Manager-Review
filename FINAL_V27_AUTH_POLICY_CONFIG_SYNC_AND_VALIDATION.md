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
2. **Missing / Unverified Row:** `IF NOT FOUND OR v_cfg.is_verified IS NOT TRUE THEN RETURN FALSE; END IF;` — missing or unverified configuration **fails CLOSED**, never silently treating it as "unconfigured".
3. **Timebox Check:** If `v_cfg.timebox_mode = 'enforced'`, require `(s.created_at + v_cfg.max_session_lifetime) > pg_catalog.now()`.
4. **Inactivity Check:** If `v_cfg.inactivity_mode = 'enforced'`, require `(pg_catalog.coalesce(s.refreshed_at, s.created_at) + v_cfg.inactivity_timeout) > pg_catalog.now()`.

---

## 3. Dashboard Sync & Deployment/CI Verification Gate
- **Honest Limitation:** Supabase GoTrue does not automatically push Dashboard Auth settings into PostgreSQL.
- **Sync & Verification Workflow:** During deployment/CI (and whenever Dashboard Auth settings change), a privileged deployment script queries Supabase Management API / `supabase/config.toml` Auth settings, computes `config_checksum`, updates `private.auth_policy_config`, and sets `is_verified = TRUE` only after verifying checksum parity. If sync fails, `is_verified` remains `FALSE` and sensitive access stays disabled.
