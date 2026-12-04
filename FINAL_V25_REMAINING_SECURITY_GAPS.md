# DPDC Bill Manager 2.0 — v2.5 Remaining Security Gaps & Pre-Implementation Risks

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.5` (Documentation-Only Audit — Phase B1 NOT Started)

---

## 1. Critical Gap Resolved in v2.5
- **Pre-Password-Change Access JWT Window:** **RESOLVED** at the specification level via `public.is_current_session_valid()` checking `auth.sessions` row existence **and** microsecond `s.created_at >= private.user_session_controls.min_session_created_at`, committed atomically with `must_change_password = FALSE`.

---

## 2. Remaining Unresolved Risks & Pre-Implementation Decisions

| # | Risk / Open Item | Impact | Mitigation / Action Required Before Implementation |
| :---: | :--- | :--- | :--- |
| **1** | **Access to `auth.sessions` in Supabase Postgres (Unresolved Live-Env Check)** | `is_current_session_valid()` queries `auth.sessions` (`id`, `user_id`, `created_at`, `not_after`) inside a `SECURITY DEFINER` function owned by `postgres`. | Verify in **Phase B2** on the target Supabase instance that `postgres` has `SELECT` on `auth.sessions` under `SET search_path = ''`, while keeping `auth.sessions` strictly revoked from `anon` and `authenticated`. |
| **2** | **Offline First-Time Username Login** | `tenant-username-login` requires internet for initial login. | Acceptable operational constraint; document for users. |
| **3** | **Target DB `pgcrypto` Schema Check** | Must verify whether `pgcrypto` is in `extensions` or `public` before `006`. | Mandatory pre-migration `pg_extension` query in B1. |
| **4** | **Git Initialization & Edge Secrets** | `.git` absent in `D:\All APK\DPDC`; Edge Functions require `SUPABASE_SERVICE_ROLE_KEY` in Edge Runtime secrets only. | Complete before Phase B1/C. |
| **5** | **Unverified Runtime Execution** | `T01`–`T36` and `006`/`007` are documentation-only until Phase B2/C executes them. | Do not claim runtime readiness until live tests pass. |
