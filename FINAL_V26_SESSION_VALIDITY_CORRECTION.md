# DPDC Bill Manager 2.0 — v2.6 Session Validity & Inactivity Timeout Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.6` (Documentation-Only Correction — Phase B1 NOT Started)

---

## 1. GoTrue Session Behavior & Honest SQL Parity Limitation

Per official Supabase GoTrue documentation:
- `auth.sessions` rows remain in the database until cleanup/deletion, and `timebox` / `inactivity_timeout` settings (Pro+ plans) live in GoTrue's Auth server configuration — **not** in a native PostgreSQL `auth.config` table.
- Consequently, **exact automatic parity with GoTrue `timebox` and `inactivity_timeout` cannot be guaranteed through SQL alone** unless those configured intervals are explicitly mirrored into PostgreSQL.
- Additionally, `auth.sessions.refreshed_at` is **`NULL`** on newly created sessions before their first token refresh (so last activity must use `COALESCE(s.refreshed_at, s.created_at)`).

---

## 2. Authoritative v2.6 `public.is_current_session_valid()` Design

1. **Mirrored Policy Table (`private.auth_policy_config` — Fail-Closed `v2.7`):**
   - See `FINAL_V27_AUTH_POLICY_CONFIG_SYNC_AND_VALIDATION.md` for full schema (`id`, `is_verified`, `timebox_mode`, `max_session_lifetime`, `inactivity_mode`, `inactivity_timeout`, `config_version`, `config_checksum`, `updated_at`). Missing or unverified row (`is_verified <> TRUE`) **fails CLOSED (`RETURN FALSE`)**.
2. **All 5 Server-Side Checks in `public.is_current_session_valid()` (`SECURITY DEFINER`, `SET search_path = ''`):**
   - **Valid `NULLIF` Extraction:** `v_session_id := NULLIF(auth.jwt() ->> 'session_id', '')::UUID;`
   - **Check 1 (Row Exists & Owner Match):** `s.id = v_session_id AND s.user_id = auth.uid()` in `auth.sessions s`.
   - **Check 2 (`not_after` Cutoff):** `s.not_after IS NULL OR s.not_after > pg_catalog.now()`.
   - **Check 3 (Fail-Closed Credential Rotation Cutoff — `v2.7`):** Requires existing `private.user_session_controls` row (`IF NOT FOUND OR v_min_created IS NULL THEN RETURN FALSE; END IF;`) and `s.created_at >= v_min_created` *(supersedes v2.6 `NOT EXISTS`)*.
   - **Check 4 (Configured Timebox):** If `timebox_mode = 'enforced'`, `(s.created_at + max_session_lifetime) > pg_catalog.now()`.
   - **Check 5 (Configured Inactivity & `NULL refreshed_at`):** If `inactivity_mode = 'enforced'`, `(COALESCE(s.refreshed_at, s.created_at) + inactivity_timeout) > pg_catalog.now()`.
3. **Defense-in-Depth:** Pair `is_current_session_valid()` with a short configured Supabase `JWT_EXPIRY` so GoTrue enforces native `timebox` / `inactivity_timeout` on every refresh cycle.

---

## 3. Mandatory v2.6 Tests (`T37`–`T46`)

| ID | Test Case | Expected Result |
| :---: | :--- | :--- |
| **T37** | **Expired `not_after` With Row Present** | `auth.sessions` row exists with `not_after <= NOW()`; `is_current_session_valid()` returns `FALSE`. |
| **T38** | **Inactivity Timeout With Row Present** | `COALESCE(refreshed_at, created_at) + inactivity_timeout <= NOW()` while row exists; RLS denies access. |
| **T39** | **`NULL refreshed_at` New Session** | Newly created session (`refreshed_at IS NULL`) uses `created_at` and passes while within `inactivity_timeout`. |
| **T40** | **Valid Recently Refreshed Session** | Active session with `refreshed_at` within `inactivity_timeout` passes `is_current_session_valid()`. |
| **T41** | **Old JWT After Password Change** | Pre-change session (`s.created_at < min_session_created_at`) is denied immediately by RLS. |
| **T42** | **Old JWT After Global Suspension** | Global suspension sets `min_session_created_at = NOW()` + Auth ban; old JWTs fail immediately. |
| **T43** | **New Session After Password Change** | Post-change session (`s.created_at >= min_session_created_at`) passes RLS. |
| **T44** | **Same-Second Login Collision** | Old & new logins within the same integer second are cleanly separated by microsecond `TIMESTAMPTZ`. |
| **T45** | **Missing `user_session_controls` Row *(v2.7 Fail-Closed)*** | User has valid `auth.sessions` row but missing `private.user_session_controls` row | `is_current_session_valid()` **returns `FALSE` (DENY)**; all protected access blocked until control row is initialized. |
| **T46** | **Database Transaction Rollback** | Simulated DB failure inside `complete-first-login-password-change` rolls back `min_session_created_at` & `must_change_password` atomically. |
