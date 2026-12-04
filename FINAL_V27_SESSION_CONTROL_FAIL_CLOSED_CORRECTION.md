# DPDC Bill Manager 2.0 — v2.7 Session Control Fail-Closed Correction

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.7` (Documentation-Only Correction — Phase B1 NOT Started)

---

## 1. Fail-Closed Correction for `private.user_session_controls`

- **Previous v2.5/v2.6 Defect:** `is_current_session_valid()` used `NOT EXISTS (SELECT 1 FROM private.user_session_controls ...)`, which **failed OPEN** if a user's control row was missing, deleted, or never initialized.
- **Authoritative v2.7 Fail-Closed Rule:**
  - Inside `public.is_current_session_valid()` (`SECURITY DEFINER`, `SET search_path = ''`):
    1. Query `SELECT usc.min_session_created_at INTO v_min_created FROM private.user_session_controls usc WHERE usc.auth_user_id = auth.uid();`
    2. **`IF NOT FOUND OR v_min_created IS NULL THEN RETURN FALSE; END IF;`** — missing, deleted, or corrupted control rows **always DENY access**.
    3. `IF v_session_created_at < v_min_created THEN RETURN FALSE; END IF;`

---

## 2. Lifecycle Initialization, Backfill & Concurrency

1. **Existing Accounts Backfill (Migration `006` — Before Enabling Enforcement):**
   - `INSERT INTO private.user_session_controls (auth_user_id, min_session_created_at) SELECT id, '1970-01-01T00:00:00Z'::TIMESTAMPTZ FROM auth.users ON CONFLICT (auth_user_id) DO NOTHING;`
   - Ensures every existing Owner account has a valid row before `is_current_session_valid()` is enforced in RLS.
2. **New Owner / User Sign-Up Trigger:**
   - `AFTER INSERT ON auth.users` trigger atomically inserts `(NEW.id, '1970-01-01T00:00:00Z')` with `ON CONFLICT (auth_user_id) DO NOTHING`.
3. **Tenant Provisioning (`provision-tenant-account`):**
   - Atomically initializes `private.user_session_controls` alongside `private.tenant_login_aliases` (`status = 'pending_activation'`). If control-row initialization fails, the entire transaction rolls back and the account cannot be activated.
4. **Concurrent / Duplicate Initialization:**
   - Primary key on `auth_user_id` + `ON CONFLICT (auth_user_id) DO NOTHING` prevents duplicate rows and race conditions.
5. **Global Suspension vs Property-Scoped Suspension:**
   - **Global Suspension:** Atomically sets `private.tenant_login_aliases.status = 'suspended'`, `private.user_session_controls.min_session_created_at = pg_catalog.now()`, Auth ban, and global refresh-token revocation.
   - **Property-Scoped Suspension:** Sets `property_memberships.status = 'suspended'` for that property **only** — leaves `private.user_session_controls` and unrelated properties (Owner/Manager/Tenant) unaffected.
6. **T45 Updated:** Missing `private.user_session_controls` row now **MUST return `FALSE` (DENY)**, not pass.
