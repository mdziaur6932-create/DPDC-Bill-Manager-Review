# DPDC Bill Manager 2.0 — v3.6 Identity Reference & Rebind Inventory

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.6` (Documentation-Only Inventory — Phase B1 NOT Approved)

---

## Complete Reference Inventory (`old_auth_user_id` vs `new_auth_user_id`)

| Table / Helper / Path | Reference Column(s) | Category | Exact Action During Identity Replacement |
| :--- | :--- | :--- | :--- |
| `public.users` | `id` | **Must NOT Be Deleted** | Keep `old_auth_user_id` row intact so historical FKs (`audit_logs`) never cascade-delete; `on_auth_user_created` creates a new `public.users` row for `new_auth_user_id`. |
| `public.property_memberships` | `user_id` | **Rebind** (Tenant rows) | Rebind Tenant row `user_id` from `old_auth_user_id` -> `new_auth_user_id` (or mark `old` `'inactive'` and insert `'pending'` for `new`). |
| `public.tenancies` | `tenant_user_id` | **Rebind** | Update `tenant_user_id = new_auth_user_id` inside atomic DB rebind TX (`status = 'pending'` until activation). |
| `private.tenant_login_aliases` | `auth_user_id` | **Rebind** | Update `auth_user_id = new_auth_user_id`, set `must_change_password = TRUE`, `status = 'pending_activation'`, `temp_password_expires_at`, and new `activation_token_hash`. |
| `public.tenant_invitations` | `invited_by`, `(property_id, unit_id)` | **Revoke Old + Issue New** | Cancel prior `'pending'` invitations (`status = 'cancelled'`); insert new `SHA-256(inviteToken)` invitation bound to `new_auth_user_id`. |
| `private.user_session_controls` | `auth_user_id` | **Revoke Old + Fresh New** | Set `old`: `is_permanently_revoked = TRUE`, `rotation_pending = TRUE`, `min_session_created_at = 'infinity'`. `new` gets fresh row (`rotation_pending = FALSE`, `is_permanently_revoked = FALSE`). |
| `private.credential_rotation_attempts` | `auth_user_id` | **Historical + Superseded** | Mark `old` open attempts `'superseded_by_identity_replacement'`; never delete audit trail. |
| `public.audit_logs` | `user_id` | **Historical — Do NOT Rewrite/Delete** | Preserve all existing `old_auth_user_id` rows; insert `provisioning.identity_replaced` recording `old_auth_user_id` and `new_auth_user_id`. |
| `public.bill_results` | `user_id` (Owner), `tenant_user_id`, `tenancy_id` | **Historical — Preserve Integrity** | Do **not** alter Owner `user_id` or published `bill_results` (`trg_lock_bill_tenant_identity` forbids mutating `tenant_user_id` on published bills; pre-activation Tenants have zero published bills). |
| `public.payments` | `user_id` (Owner), `tenancy_id` | **Historical — Preserve Integrity** | Do **not** alter Owner `user_id` or historical payment records; Tenant read access flows via `tenancies.tenant_user_id`. |
| PIM tables (`personal_information`, etc.) | `user_id` | **Owner-Only (Unaffected)** | Tenants have zero PIM access (`is_active_owner()`). |
| Sync tables (`sync_metadata`, `sync_history`) | `user_id` | **Revoked on Old** | `old_auth_user_id` denied by `is_current_session_valid()`; `new` syncs under `new_auth_user_id`. |
| Storage (`dpdc-bill-pdfs`) | Path `property/{pid}/tenancy/{tid}/bill/{bid}.pdf` | **Tenancy-Scoped (No File Move Needed)** | RLS checks `can_access_tenancy(folder[4])`, which resolves `tenancies.tenant_user_id = auth.uid()` -> `new_auth_user_id` automatically gains access; `old` automatically denied. |
| Edge Function Helpers | `is_current_session_valid`, `can_access_tenancy`, `has_completed_password_setup` | **All Check `is_permanently_revoked IS NOT TRUE`** | `old_auth_user_id` denied across every Edge Function, RLS policy, and Storage policy. |
