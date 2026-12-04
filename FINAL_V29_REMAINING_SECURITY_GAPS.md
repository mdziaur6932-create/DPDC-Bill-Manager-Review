# DPDC Bill Manager 2.0 — v2.9 Remaining Security Gaps & Pre-Implementation Risks

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.9` (Documentation-Only Audit — Phase B1 NOT Started)

---

## 1. Issues Resolved in v2.9
1. **Orphaned Auth User Contradiction:** Corrected `user_session_controls` trigger behavior vs RLS proof; proved orphan isolation via `property_memberships`, `tenancies`, and added explicit `owner_memberships` guard on PIM & `dpdc-attachments`/`dpdc-backups` Storage.
2. **Temporary Credential Retry:** Specified mandatory rotation (`updateUserById` + `FOR UPDATE` + old token cancellation + global session revocation) without ever storing plaintext passwords or overwriting existing multi-property users' permanent passwords.
3. **Config Freshness (`last_verified_at` + `max_verification_age`):** Closed the stale `is_verified = TRUE` gap so missed syncs or API outages automatically fail CLOSED.

---

## 2. Remaining Unresolved Operational Risks (Pending Live Execution)
1. **Unavoidable Drift Sub-Window (`<= max_verification_age`):** Manual Dashboard edits between scheduled reconciliations are bounded by `max_verification_age`, not instantaneous.
2. **Live PostgreSQL Compilation (`T64`) & `auth.sessions` Privilege Check (Phase B1/B2).**
3. **Target `pgcrypto` Schema Check (`pg_extension`) before `006`.**
4. **CI Management API Token (`GET /v1/projects/{ref}/config/auth`) & Edge Runtime `SUPABASE_SERVICE_ROLE_KEY`.**
5. **Git Initialization in `D:\All APK\DPDC` & Runtime Execution of `T01`–`T94`.**
