# DPDC Bill Manager 2.0 — v3.0 GitHub Publishing & Verification Report

**Project Root:** `D:\All APK\DPDC` *(Strictly Documentation-Only — No `.git`, No App Code, No Migrations Modified)*  
**Review Repository:** `https://github.com/mdziaur6932-create/DPDC-Bill-Manager-Review` (`main`)  
**Parent Commit SHA (`v2.9`):** `5be46a48102dc06a47a4b381c49c55b0b31cdd4c`  
**Published Commit SHA (`v3.0`):** `c1077b444d5febd329572a7191ec2a36fbf55d4b`  
**Phase B1 Status:** **NOT APPROVED** (Documentation-Only Audit)  
**Publishing Note:** Commit `c1077b444d5febd329572a7191ec2a36fbf55d4b` contained the 13 files below (`6` added, `7` modified). This report file (`V30_GITHUB_PUBLISHING_REPORT.md`) was generated locally immediately after the `v3.0` push verification and is published in the `v3.1` commit.  
**SHA-256 Verification Method:** Each of the 13 files was fetched via `Invoke-WebRequest` from `https://raw.githubusercontent.com/mdziaur6932-create/DPDC-Bill-Manager-Review/c1077b444d5febd329572a7191ec2a36fbf55d4b/<file>`, normalized from CRLF (`\r\n`) to LF (`\n`) in UTF-8, and hashed with `SHA256` against the corresponding LF-normalized UTF-8 local file in `D:\All APK\DPDC\docs\upgrade-reports\`. All 13 comparisons succeeded (`HTTP 200`, `Match=True`).

---

## 1. Published Files & SHA-256 Read-Back Verification

All 13 changed files (6 added, 7 modified) were fetched back from `https://raw.githubusercontent.com/mdziaur6932-create/DPDC-Bill-Manager-Review/c1077b444d5febd329572a7191ec2a36fbf55d4b/<file>` (`HTTP 200`) and verified against `D:\All APK\DPDC\docs\upgrade-reports\` (LF-normalized UTF-8 SHA-256):

| Status | File | HTTP | Match | SHA-256 (`c1077b4...`) |
| :---: | :--- | :---: | :---: | :--- |
| `A` | `FINAL_V30_CREDENTIAL_ROTATION_SAGA_AND_RECOVERY.md` | 200 | `True` | `2abf76e8f0020bfb49db7e012cf5d3800a6cce2b2b0dddcc4d065fe0ea83cd33` |
| `A` | `FINAL_V30_AUTH_CONFIG_FRESHNESS_GOVERNANCE.md` | 200 | `True` | `512dab448ed0e2942726e3a2803340fad334df6c48aeee0ccc69bddc89b3dfe6` |
| `A` | `FINAL_V30_PIM_AUTHORIZATION_SCOPE_AUDIT.md` | 200 | `True` | `399e6f5b7149574026b22ddc9443905e3e936ea7d1c40c3728331a78f8743e91` |
| `A` | `FINAL_V30_POLICY_BY_POLICY_RLS_STORAGE_MATRIX.md` | 200 | `True` | `bccba076a1d5ae6a115298c919a11d6eca234cf42c7d8321aba183cf0bb373b3` |
| `A` | `FINAL_V30_SECURITY_TEST_MATRIX.md` | 200 | `True` | `68e257a4f59c2b06883c59a80ae248826bf6999eaef0ee7eee2516a2ac09b4b7` |
| `A` | `FINAL_V30_REMAINING_SECURITY_GAPS.md` | 200 | `True` | `92c851b81b925d9c2648b8b526079c669708b45637cc0a13ae336543c0105282` |
| `M` | `FINAL_V29_TEMPORARY_CREDENTIAL_RETRY_AND_RECOVERY.md` | 200 | `True` | `6a1e6f931b471de1bc148379f6ee7094c34b48bf865836c1178e0e73aee15456` |
| `M` | `FINAL_V29_AUTH_CONFIG_FRESHNESS_AND_DRIFT_CONTROL.md` | 200 | `True` | `19494f03139031637811cea3af8da89937a594b9e3d547ef2a96e74634a49fc7` |
| `M` | `FINAL_V29_END_TO_END_RLS_STORAGE_POLICY_AUDIT.md` | 200 | `True` | `5cae7af09e674d913f95613319b23bea1d002d264a17eae20da2ad253d7c3226` |
| `M` | `FINAL_V28_AUTH_PROVISIONING_ATOMICITY_AND_RECOVERY.md` | 200 | `True` | `d886abc8abffd24895bf6428b28dbc547e2d0386b6161689dc73bf0018c9d9cd` |
| `M` | `FINAL_TENANT_ACCOUNT_PROVISIONING_AND_RECOVERY.md` | 200 | `True` | `5c09c9661903d2fad6388f15d3b173a1b6c28ff2605311007ecf26e1a06d9ab1` |
| `M` | `FINAL_SECURITY_AND_RLS_SPECIFICATION.md` | 200 | `True` | `8cbf656b4cf3e09f7b6ffd95c91592d72f9f7109cd308aab7fbdbc1bf83dd059` |
| `M` | `FINAL_PHASE_B_APPROVAL_CHECKLIST.md` | 200 | `True` | `a2a81ce83157dc14b4f1bfd65164101d28f75e432e64e19cdf6c74888e6f69bc` |

---

## 2. Summary of v3.0 Corrections

1. **Credential Rotation Saga & Admin Revocation:** Replaced non-existent `auth.admin.signOut(userId)` assumption with atomic PostgreSQL `SECURITY DEFINER` revocation (`min_session_created_at = pg_catalog.now()` + `DELETE FROM auth.sessions`) and `private.credential_rotation_attempts` Saga covering all 7 partial-failure and concurrency cases without storing plaintext passwords.
2. **Freshness Governance & Boundary `<=`:** Changed `(last_verified_at + max_verification_age) < pg_catalog.now()` to `<= pg_catalog.now()` (fail-closed at exact boundary) and defined `CHECK (5 minutes .. 24 hours)`, authority (`service_role`), auditing, and restoration steps.
3. **PIM Zero-Regression Scope:** Documented `006` backfill of `public.owner_memberships` for existing 1.0 Owners while keeping `on_auth_user_created` free of `owner_memberships`, guaranteeing zero regression for 1.0 Owners and full denial for Tenant-only, Manager-only, Orphaned, and Suspended accounts.
4. **Policy-by-Policy RLS & Storage Matrix:** Distinguished inspected `001`–`005` policies from planned `006`/`007` policies across every table and storage bucket, with specification-only tests `T95`–`T108`.
