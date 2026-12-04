# DPDC Bill Manager 2.0 — v2.9 Auth Configuration Freshness & Drift Control

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.9` (Documentation-Only Specification)

---

## 1. Solving Stale `is_verified = TRUE` When Dashboard Changes or Sync Fails

In v2.8, `private.auth_policy_config` relied on `is_verified = TRUE` updated by a scheduled reconciliation job. If a manual Dashboard change occurred or the reconciliation job failed/stopped running, `is_verified` could remain `TRUE` indefinitely.

### v2.9 Freshness Columns on `private.auth_policy_config`
- `last_verified_at TIMESTAMPTZ` (nullable until first verified sync; updated only when `GET /v1/projects/{ref}/config/auth` parity passes)
- `max_verification_age INTERVAL NOT NULL` (explicitly configured operational parameter matching the deployment's reconciliation SLA — **not** hardcoded in SQL)

### Fail-Closed Freshness Check in `public.is_current_session_valid()`
```sql
SELECT * INTO v_cfg FROM private.auth_policy_config WHERE id = TRUE;
IF NOT FOUND
   OR v_cfg.is_verified IS NOT TRUE
   OR v_cfg.last_verified_at IS NULL
   OR v_cfg.max_verification_age IS NULL
   OR (v_cfg.last_verified_at + v_cfg.max_verification_age) <= pg_catalog.now()
THEN
  RETURN FALSE;
END IF;
```
- **Automatic Stale Denial (`<=` Boundary Fail-Closed — v3.0):** Even if `is_verified` is still `TRUE`, any Management API outage, invalid token, checksum mismatch, or missed reconciliation reaching or exceeding `max_verification_age` (`<= pg_catalog.now()`) **automatically causes `is_current_session_valid()` to fail CLOSED (`FALSE`)**. See `FINAL_V30_AUTH_CONFIG_FRESHNESS_GOVERNANCE.md` for `CHECK` bounds (`5 minutes` to `24 hours`), governance authority, and restoration steps.
- **Honest Manual Drift Window:** Instantaneous detection of manual Dashboard changes outside the 7-step procedure is not natively guaranteed by Supabase GoTrue without webhooks; `max_verification_age` strictly bounds the maximum unverified drift window.
- **Renewal & Audit:** Each successful `GET /v1/projects/{ref}/config/auth` parity check updates `last_verified_at = pg_catalog.now()`, `is_verified = TRUE`, and logs `security.auth_config_verified` in `public.audit_logs`.
