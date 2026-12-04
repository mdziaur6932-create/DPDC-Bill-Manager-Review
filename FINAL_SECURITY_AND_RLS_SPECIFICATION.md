# DPDC Bill Manager 2.0 — Final Security & RLS Specification

**Project Root:** `D:\All APK\DPDC`  
**Core Rule:** Client-side menu hiding is UI only. Authoritative security lives in PostgreSQL RLS, hardened `SECURITY DEFINER` functions, and Storage policies. Service-role keys are strictly banned from all client/native bundles.

---

## 1. Hardened `SECURITY DEFINER` Helper Functions

All helper functions follow this mandatory template:
- `LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''` (empty search path — strictest hardening)
- Schema-qualified references for every table, function, type, and extension (`public.property_memberships`, `public.properties`, `public.tenancies`, `auth.uid()`, `pg_catalog.encode`, `extensions.digest`).
- Revoke unnecessary `CREATE` on schema `public` from `PUBLIC`.
- Owned by privileged migration role (`postgres`); `REVOKE ALL ON FUNCTION ... FROM PUBLIC; GRANT EXECUTE ON FUNCTION ... TO authenticated;`
- Strict `NULL` input checks returning `FALSE` safely (never throwing raw internal errors to callers).

### 1.1 `public.is_property_owner(p_property_id UUID) RETURNS BOOLEAN`
- Returns `FALSE` if `auth.uid() IS NULL OR p_property_id IS NULL` OR `NOT public.is_current_session_valid()` (`v2.5`–`v3.1` `auth.sessions` + `min_session_created_at` + `rotation_pending IS NOT TRUE` + freshness `<= pg_catalog.now()` check; see `FINAL_V31_EXHAUSTIVE_RLS_STORAGE_POLICY_INVENTORY.md`).
- Checks **both** `public.property_memberships` (`property_id = p_property_id AND user_id = auth.uid() AND role = 'owner' AND status = 'active'`) **and** `public.properties` (`id = p_property_id AND deleted_at IS NULL`).
- **Conflict Rule:** If `p.owner_id IS NOT NULL AND p.owner_id <> auth.uid()`, returns **`FALSE` (DENY)** even if a stale membership row exists — conflicting ownership never grants access.

### 1.2 `public.can_access_tenancy(p_tenancy_id UUID) RETURNS BOOLEAN`
- Replaces `is_active_tenant_of_tenancy()` to match exact semantics.
- Returns `FALSE` if `auth.uid() IS NULL OR p_tenancy_id IS NULL`.
- **Mandatory Password Setup & Session Gate (`v2.2`–`v2.8` Fail-Closed):** Requires `public.has_completed_password_setup()` (`must_change_password = FALSE` AND `public.is_current_session_valid()` using valid `NULLIF(...)` + `COALESCE(...)`, `not_after`, fail-closed `private.user_session_controls`, and Management-API-reconciled `private.auth_policy_config`) so pre-change, expired, idle, or uninitialized Access JWTs are denied immediately across Tenant tables and `dpdc-bill-pdfs` Storage.
- Returns `TRUE` iff `EXISTS (SELECT 1 FROM public.tenancies t JOIN public.property_memberships pm ON pm.property_id = t.property_id AND pm.user_id = auth.uid() WHERE t.id = p_tenancy_id AND t.tenant_user_id = auth.uid() AND t.deleted_at IS NULL AND pm.role = 'tenant' AND pm.status IN ('active', 'historical'))`.
- Allows a tenant to read their own **active or historical ended** tenancy records (`status = 'historical'` after move-out), while `pm.status = 'suspended'` immediately denies that property without affecting other properties.

### 1.3 `public.is_authorized_manager(p_property_id UUID, p_permission_key TEXT) RETURNS BOOLEAN`
- Requires `public.is_current_session_valid()` (`v2.7`).
- **Hard-Denied Sensitive Keys:** If `p_permission_key` is not in the explicit non-sensitive allowlist (`'view_reports'`, `'enter_readings'`, `'prepare_draft_bills'`, `'record_payments'`, `'manage_tenants'`), returns **`FALSE`** immediately. Manager can **never** exceed Owner or gain `approve_bill`, `publish_bill`, `revise_bill`, `void_bill`, `delete_property`, or `manage_tariffs`.
- Checks `public.property_memberships` (`role = 'manager'`, `status = 'active'`, `jsonb_typeof(permissions_json) = 'object'`, and `(permissions_json -> p_permission_key) = 'true'::JSONB`). Any missing, string `"true"`, numeric `1`, or malformed value returns **`FALSE`**.

---

## 2. Phase B1 Default-Deny & Phase C Tenant Enablement

- In **Phase B1** (`006`), Tenant RLS policies are **NOT** enabled yet (default-deny for Tenant reads/writes). Only Owner policies via `is_property_owner()` are active.
- In **Phase C** (`007`), after Auth binding, Dexie account-switch purge, and B2 tests pass, Tenant `SELECT` policies (via `can_access_tenancy()`) and `accept_tenant_invitation()` are enabled.

---

## 3. Private Storage & Signed URL Security (`dpdc-attachments`, `dpdc-backups`, `dpdc-bill-pdfs`)

- All 3 buckets have `public = FALSE`.
- **`dpdc-attachments` & `dpdc-backups` (`v2.9`/`v3.0` Hardened):** Owner-only (`auth.uid()::text = (storage.foldername(name))[1]` AND `public.is_current_session_valid()` AND active `public.owner_memberships` row AND `is_property_owner` where property-scoped). Existing 1.0 Owners are backfilled into `owner_memberships` in `006` for zero regression; Orphaned Auth users, Managers, and Tenants have **zero** access (including `INSERT`). See `FINAL_V30_PIM_AUTHORIZATION_SCOPE_AUDIT.md` and `FINAL_V30_POLICY_BY_POLICY_RLS_STORAGE_MATRIX.md`.
- **`dpdc-bill-pdfs`:** Canonical object path: `property/{property_id}/tenancy/{tenancy_id}/bill/{bill_result_id}.pdf`.
  - **Owner:** `SELECT/INSERT` on `is_property_owner(folder[2]::uuid)`; **no arbitrary UPDATE/DELETE** of published bill PDFs (new revisions write a versioned filename `bill/{bill_result_id}_v{rev}.pdf`).
  - **Tenant:** `SELECT` only when `can_access_tenancy(folder[4]::uuid)` AND the corresponding `public.bill_results` row is `bill_status IN ('published', 'partially_paid', 'paid')`.
  - **Signed URLs:** Generated server-side / authenticated client via `createSignedUrl(path, 60)` (60-second expiry); object ID guessing fails RLS `SELECT` check at creation time (`storage.objects`). *(Note: per `FINAL_V35_SIGNED_URL_REVOCATION_AND_OFFLINE_CACHE_AUDIT.md`, once issued, signed URLs bypass Storage RLS for up to 60s even if sessions are revoked.)*
