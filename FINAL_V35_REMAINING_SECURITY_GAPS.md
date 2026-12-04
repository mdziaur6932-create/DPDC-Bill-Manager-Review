# DPDC Bill Manager 2.0 — v3.5 Remaining Security Gaps & Boundaries

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.5` (Documentation-Only Audit — Phase B1 NOT Approved)

---

## 1. Remaining Residual Risks & Provider Boundaries

1. **Signed URL 60-Second Bearer Window:** Already-issued `dpdc-bill-pdfs` signed URLs bypass Storage RLS until their `60s` expiry; `auth.sessions` deletion prevents *new* signed URL creation but cannot revoke an in-flight `60s` URL (`FINAL_V35_SIGNED_URL_REVOCATION_AND_OFFLINE_CACHE_AUDIT.md`).
2. **Offline Device Cache & Exported Files:** Cannot be remotely wiped while a device is disconnected (`FINAL_V34_OFFLINE_TENANT_DATA_SECURITY_LIMITATIONS.md`).
3. **GoTrue Email Release on Tombstoned `auth_user_id_old`:** Identity replacement requires freeing the Tenant's Gmail from `auth_user_id_old` (`FINAL_V36_GMAIL_RELEASE_AND_AUTH_CREATION_AUDIT.md`); exact GoTrue Admin `updateUserById({ email, ban_duration })` + `createUser` sequence must be verified in approved Phase B1 (`FINAL_V36_REMAINING_SECURITY_GAPS.md`).
4. **Pre-B1 Approval Gate:** Specification-only tests `T01`–`T184` have **not** been executed; Phase B1 remains **NOT APPROVED**.
