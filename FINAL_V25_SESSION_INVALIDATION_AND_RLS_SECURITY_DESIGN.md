# DPDC Bill Manager 2.0 — v2.5 Session Invalidation & RLS Security Design

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.5` (Documentation-Only Security Design — Phase B1 NOT Started)

---

## 1. Threat Model: Why Refresh-Token Revocation Alone Fails

Per official Supabase Auth documentation & GoTrue `auth.sessions` schema:
- Every Supabase Access JWT contains `sub` (User UUID), `session_id` (UUID matching `auth.sessions.id`), and `iat` (Unix integer seconds).
- Verified `auth.sessions` columns: `id` (UUID PK), `user_id` (UUID), `created_at` (`TIMESTAMPTZ`), `updated_at` (`TIMESTAMPTZ`), `not_after` (`TIMESTAMPTZ`, nullable — absolute time-box / forced invalidation cutoff), `refreshed_at` (`TIMESTAMPTZ`, nullable — last token refresh timestamp). **Note:** `auth.sessions` does **not** have `active` or `revoked_at` columns; GoTrue deletes rows or sets `not_after <= NOW()`.
- Calling `auth.signOut({ scope: 'others' })` revokes refresh tokens and removes other `auth.sessions` rows, **but** already-minted Access JWTs remain cryptographically valid until `exp` if RLS only checks `auth.uid()` and `must_change_password = FALSE`.
- **Vulnerability in v2.4:** Once `must_change_password` flips to `FALSE`, an old temporary-session Access JWT still held by another tab/device/attacker could immediately pass `has_completed_password_setup()` until `exp`.

---

## 2. Authoritative v2.5 Solution: `auth.sessions` + Microsecond `min_session_created_at`

Instead of relying on refresh-token revocation or 1-second-granularity `iat` alone (which suffers from same-second race conditions), v2.5 enforces **two server-side checks inside `public.is_current_session_valid()`** (`SECURITY DEFINER`, `SET search_path = ''`):

1. **Private Session Control Table (`private.user_session_controls`):**
   - `auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
   - `min_session_created_at TIMESTAMPTZ NOT NULL DEFAULT '1970-01-01T00:00:00Z'` (microsecond precision)
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`
   - Protected by `REVOKE ALL ON SCHEMA private` / `ALL TABLES IN SCHEMA private` from `PUBLIC, anon, authenticated`.
2. **RLS Helper `public.is_current_session_valid() RETURNS BOOLEAN` (`v2.7` Fail-Closed):**
   - Extracts `v_session_id := NULLIF(auth.jwt() ->> 'session_id', '')::UUID;` *(valid SQL syntax per `FINAL_V26_SQL_AND_AUTH_SCHEMA_AUDIT.md`)*.
   - Queries `auth.sessions s` where `s.id = v_session_id AND s.user_id = auth.uid() AND (s.not_after IS NULL OR s.not_after > pg_catalog.now())`.
   - **Fail-Closed `user_session_controls` (`v2.7`):** Explicitly requires a matching `private.user_session_controls` row (`IF NOT FOUND OR v_min_created IS NULL THEN RETURN FALSE; END IF;`) and `s.created_at >= v_min_created` *(superseding v2.5/v2.6 `NOT EXISTS` per `FINAL_V27_SESSION_CONTROL_FAIL_CLOSED_CORRECTION.md`)*.
   - **Fail-Closed `auth_policy_config` (`v2.7`):** Requires singleton `private.auth_policy_config` row with `is_verified = TRUE` (`IF NOT FOUND OR is_verified IS NOT TRUE THEN RETURN FALSE; END IF;`) and enforces `timebox_mode` / `inactivity_mode` (`COALESCE(s.refreshed_at, s.created_at)`) when `'enforced'`.
   - Returns `TRUE` **only** if all active session, `not_after`, fail-closed `user_session_controls`, and verified `auth_policy_config` checks pass.
3. **RLS Integration:**
   - `public.has_completed_password_setup()` calls `public.is_current_session_valid()` **AND** checks `must_change_password = FALSE`.
   - `public.is_property_owner()` and `public.can_access_tenancy()` also require `public.is_current_session_valid()` so **both** Owners and Tenants across all properties get immediate Access JWT invalidation on password change or global suspension without breaking multi-property/multi-role isolation.

---

## 3. Why This Design Eliminates Race Conditions, Privileges & Performance
- **Microsecond Precision:** `auth.sessions.created_at` has microsecond precision (`TIMESTAMPTZ`), avoiding same-second `iat` collisions.
- **Survives Failed `signOut`:** Even if `auth.signOut({ scope: 'others' })` fails due to network/API error, every pre-change `session_id` has `s.created_at < min_session_created_at` and is **immediately denied** by RLS.
- **Multi-Device Friendly:** Future logins on any device create new `auth.sessions` rows with `created_at > min_session_created_at`, so legitimate new sessions work across devices.
- **O(1) Indexed RLS Performance:** `auth.sessions(id)` and `private.user_session_controls(auth_user_id)` are primary-key lookups.
- **Minimum Privileges:** Never grant `SELECT` on `auth.sessions` to `anon` or `authenticated`. Only the `SECURITY DEFINER` function (`SET search_path = ''`, owned by `postgres`) reads `auth.sessions` (target-instance privilege verified in Phase B2).
- **Zero Client Trust:** No client Boolean, React state, `localStorage`, or Dexie purge is trusted for authorization (Dexie purge is purely local UX/device-hygiene).
