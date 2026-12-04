# DPDC Bill Manager 2.0 — v2.8 End-to-End Session Validity Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.8` (Documentation-Only Audit — Phase B1 NOT Started)

---

## 1. End-to-End Verification Checklist for `public.is_current_session_valid()`

| Check # | Requirement | Authoritative v2.8 Rule |
| :---: | :--- | :--- |
| **1** | **Valid `NULLIF` & `COALESCE` Syntax** | Uses `NULLIF(auth.jwt() ->> 'session_id', '')::UUID` and `COALESCE(s.refreshed_at, s.created_at)` (never `pg_catalog.nullif` or `pg_catalog.coalesce`). |
| **2** | **`auth.sessions` Existence & Ownership** | `s.id = v_session_id AND s.user_id = auth.uid()`. Missing row or NULL `v_session_id` returns `FALSE`. |
| **3** | **`not_after` Enforcement** | `s.not_after IS NULL OR s.not_after > pg_catalog.now()`. |
| **4** | **Required `user_session_controls` Row** | `SELECT usc.min_session_created_at INTO v_min_created FROM private.user_session_controls usc WHERE usc.auth_user_id = auth.uid();` — `IF NOT FOUND OR v_min_created IS NULL THEN RETURN FALSE; END IF;`. |
| **5** | **Credential Rotation Cutoff** | `s.created_at >= v_min_created`. |
| **6** | **Verified & Fresh `auth_policy_config` Singleton (`v2.9`)** | `SELECT * INTO v_cfg FROM private.auth_policy_config WHERE id = TRUE;` — `IF NOT FOUND OR v_cfg.is_verified IS NOT TRUE OR v_cfg.last_verified_at IS NULL OR v_cfg.max_verification_age IS NULL OR (v_cfg.last_verified_at + v_cfg.max_verification_age) < pg_catalog.now() THEN RETURN FALSE; END IF;`. |
| **7** | **Timebox Enforcement** | If `v_cfg.timebox_mode = 'enforced'`, `(s.created_at + v_cfg.max_session_lifetime) > pg_catalog.now()`. |
| **8** | **Inactivity & `NULL refreshed_at`** | If `v_cfg.inactivity_mode = 'enforced'`, `(COALESCE(s.refreshed_at, s.created_at) + v_cfg.inactivity_timeout) > pg_catalog.now()`. |
| **9** | **Drift Behavior** | External drift/unverified sync sets `is_verified = FALSE` → fails CLOSED (`FALSE`). |
| **10** | **Privilege Boundary & `search_path`** | `SECURITY DEFINER`, `SET search_path = ''`, owned by `postgres`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated`, `auth.sessions` never exposed to `anon`/`authenticated`. |
| **11** | **Unified Role Coverage** | Enforced inside `is_property_owner()`, `can_access_tenancy()`, `has_completed_password_setup()`, `is_authorized_manager()`, and Storage `dpdc-bill-pdfs` / `dpdc-attachments` / `dpdc-backups` policies. |
