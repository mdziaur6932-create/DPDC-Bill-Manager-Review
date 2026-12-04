# DPDC Bill Manager 2.0 — v2.9 Orphaned Auth User Security Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.9` (Documentation-Only Correction — Phase B1 NOT Started)

---

## 1. Resolution of v2.8 Contradiction

- **v2.8 Contradiction:** `FINAL_V28_AUTH_PROVISIONING_ATOMICITY_AND_RECOVERY.md` stated that `on_auth_user_created` creates `private.user_session_controls`, yet its orphan-recovery table claimed an orphaned Auth user had zero RLS access *"because no `user_session_controls` row exists"*.
- **Actual State After `auth.admin.createUser()` + Trigger + Failed `provision_tenant_records()`:**
  1. `auth.users` row **exists** (`email_confirm = false`, or `true` if verified later).
  2. `on_auth_user_created` trigger **already executed** inside the Auth transaction, so `public.users` AND `private.user_session_controls(auth_user_id, '1970-01-01T00:00:00Z')` **DO exist**.
  3. `private.tenant_login_aliases`, `public.tenancies`, `public.tenant_invitations`, `public.property_memberships`, and `public.owner_memberships` **do NOT exist** (rolled back when `provision_tenant_records()` failed).
  4. If `on_auth_user_created` itself fails, `auth.admin.createUser()` fails atomically and **no** `auth.users`, `public.users`, or `user_session_controls` row is created.

---

## 2. Proof That an Orphaned Auth User Cannot Access Any Protected Data

Even though `is_current_session_valid()` returns `TRUE` for an orphaned user who verifies email and logs in via Gmail:
- **Properties / Floors / Units / Billing / Payments / Readings / Tariffs / Recharges:** Every RLS policy requires `public.is_property_owner(property_id)` (needs active `'owner'` in `property_memberships` + `properties.owner_id`), `public.can_access_tenancy(tenancy_id)` (needs `tenancies.tenant_user_id = auth.uid()` + `property_memberships`), or `public.is_authorized_manager(...)`. An orphan has **zero** rows in `property_memberships`, `properties`, or `tenancies` → **100% DENIED**.
- **PIM (`personal_information` & `dpdc-attachments` / `dpdc-backups` Storage):** `on_auth_user_created` **never** creates `owner_memberships` or `properties`. Furthermore, `dpdc-attachments` and `dpdc-backups` Storage `INSERT`/`SELECT` policies require an active `public.owner_memberships` row (`status = 'active'`), preventing an orphan or Tenant-only account from uploading or reading Owner vault files.
- **`dpdc-bill-pdfs` Storage:** Requires `is_property_owner(folder[2])` or `can_access_tenancy(folder[4])` → **100% DENIED**.

---

## 3. Orphan Detection, Cleanup & Audit Logging

- **Compensating Cleanup:** On `provision_tenant_records()` failure, Edge Function calls `auth.admin.deleteUser(newAuthUserId)` and logs `provisioning.compensated`.
- **Failed Cleanup / Orphan Recovery:** If `deleteUser()` fails, Edge Function logs `provisioning.orphaned_auth_user` (`auth_user_id`, zero secrets). A scheduled cleanup/reconciliation check identifies `auth.users` rows with no `owner_memberships`, `property_memberships`, `tenancies`, or `tenant_login_aliases` older than the provisioning window for safe admin deletion or retry resumption.
