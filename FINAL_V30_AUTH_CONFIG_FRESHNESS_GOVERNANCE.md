# DPDC Bill Manager 2.0 — v3.0 Auth Configuration Freshness Governance

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.0` *(Updated in `v3.1` by `FINAL_V31_AUTH_CONFIG_PROCEDURE_SECURITY_AUDIT.md`: `SET search_path = ''`, trusted `current_user`/`auth.role()` instead of spoofable `p_actor`, `config_version`, and live-Supabase verification gates — Phase B1 NOT Approved)*

---

## 1. Governance of `private.auth_policy_config.max_verification_age`

In v2.9, `private.auth_policy_config` introduced `last_verified_at` and `max_verification_age` without defining operational bounds, authority, or boundary equality semantics.

### Authority & Access Control
- **Who May Configure:** Only `service_role` / DBA migrations via a restricted `SECURITY DEFINER` governance procedure `private.set_auth_policy_max_age(p_new_age INTERVAL, p_actor UUID)`.
- **Schema Isolation:** `REVOKE ALL ON private.auth_policy_config FROM PUBLIC, anon, authenticated;` — Owners, Tenants, Managers, and clients have **zero** read or write access.

### Protected Database Bounds (SLA-Tied)
`private.auth_policy_config` enforces a database-level `CHECK` constraint rejecting invalid, negative, zero, or dangerously large intervals:
- `CHECK (max_verification_age >= INTERVAL '5 minutes' AND max_verification_age <= INTERVAL '24 hours')`
- **Alignment with Scheduled Reconciliation:** If the scheduled Management API reconciliation job (`GET /v1/projects/{ref}/config/auth`) runs every **15 minutes**, the recommended operational `max_verification_age` is **1 hour (`INTERVAL '1 hour'`)** — tolerating up to 3 transient cron/network hiccups while strictly bounding unverified Dashboard drift to <= 1 hour.
- **Change Auditing:** Every update to `max_verification_age` inserts an immutable `public.audit_logs` record (`action = 'security.auth_policy_max_age_updated'`, recording old and new intervals and `actor_id`).

---

## 2. Exact Boundary Equality Semantics (`<=` Fail-Closed)

### v2.9 Defect Corrected
v2.9 wrote:
`(v_cfg.last_verified_at + v_cfg.max_verification_age) < pg_catalog.now()`
At the exact expiry instant (`last_verified_at + max_verification_age = now()`), `<` evaluated to `FALSE` and **allowed** the session.

### v3.0 Fail-Closed Rule
`public.is_current_session_valid()` **must** use `<=` so that exact boundary equality is treated as **expired (fail-closed)**:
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

---

## 3. Reconciliation Job Failure Modes & Safe Restoration

| Job Condition | System Behavior |
| :--- | :--- |
| **Delayed (< `max_verification_age`)** | Existing verified sessions continue operating within the bounded SLA window; warning alert emitted on first missed cron run. |
| **Disabled or Repeatedly Failing (> `max_verification_age`)** | `last_verified_at + max_verification_age <= pg_catalog.now()` triggers **automatic fail-closed denial (`FALSE`)** across all Owner, Tenant, Manager, and Storage RLS policies. Zero stale trust persists. |
| **Manual Dashboard Drift Detected (Parity Mismatch)** | Reconciliation job sets `is_verified = FALSE` immediately (without waiting for `max_verification_age` expiry), logs `security.auth_config_drift_detected`, and denies all RLS sessions until resolved. |

### Safe Restoration Procedure
1. Inspect `GET /v1/projects/{ref}/config/auth` against the required DPDC policy baseline (JWT expiry, inactivity timeout, time-box lifetime, email confirmation).
2. Restore any drifted Dashboard/Auth settings via the approved `PATCH /v1/projects/{ref}/config/auth` procedure.
3. Re-run the reconciliation job (`verify-auth-policy-sync`), confirm 100% parity, which sets `is_verified = TRUE`, `last_verified_at = pg_catalog.now()`, and logs `security.auth_config_verified`.
4. Only after Step 3 succeeds does `public.is_current_session_valid()` return `TRUE` again.
