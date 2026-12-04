# DPDC Bill Manager 2.0 — Revised Security & RLS Plan

**Principle:** Zero reliance on client-side menu hiding. All access control is enforced by **PostgreSQL RLS**, **`SECURITY DEFINER` non-recursive helper functions**, and **repository-level guards**. Service-role keys are strictly forbidden in all client/native bundles.

---

## 1. Non-Recursive RLS Helper Functions

To prevent infinite recursion when policies on `property_memberships`, `tenancies`, or `properties` query each other, define `SECURITY DEFINER SET search_path = public` helper functions (which bypass RLS internally while checking `auth.uid()`):

1. `public.is_property_owner(p_property_id UUID) RETURNS BOOLEAN`:
   - Returns `TRUE` iff `EXISTS (SELECT 1 FROM property_memberships pm WHERE pm.property_id = p_property_id AND pm.user_id = auth.uid() AND pm.role = 'owner' AND pm.status = 'active')` OR `EXISTS (SELECT 1 FROM properties p WHERE p.id = p_property_id AND p.owner_id = auth.uid() AND p.deleted_at IS NULL)`.
2. `public.is_active_tenant_of_tenancy(p_tenancy_id UUID) RETURNS BOOLEAN`:
   - Returns `TRUE` iff `EXISTS (SELECT 1 FROM tenancies t WHERE t.id = p_tenancy_id AND t.tenant_user_id = auth.uid() AND t.deleted_at IS NULL)` (supports viewing own active AND historical ended tenancies, never another tenant's tenancy).
3. `public.is_authorized_manager(p_property_id UUID, p_permission_key TEXT) RETURNS BOOLEAN`:
   - Returns `FALSE` by default; `TRUE` only if `property_memberships` has `role = 'manager'`, `status = 'active'`, AND `(permissions_json ->> p_permission_key)::BOOLEAN IS TRUE`.

---

## 2. Secure Invitation Acceptance Flow

1. Owner generates a cryptographically random 32-byte token in-app/RPC; only its `SHA-256` hash (`token_hash`) is stored in `tenant_invitations` (`status = 'pending'`, `expires_at = NOW() + INTERVAL '7 days'`).
2. Tenant signs in with Supabase Auth (`auth.uid()`).
3. Tenant calls `RPC accept_tenant_invitation(raw_token TEXT)`:
   - Computes `SHA-256(raw_token)`, matches `token_hash` where `status = 'pending'` and `expires_at > NOW()`.
   - Verifies email match (`LOWER(auth.email()) = LOWER(invited_email)` when `invited_email` is set) so another user cannot hijack the token.
   - Atomically marks invitation `'accepted'`, sets `accepted_by_user_id = auth.uid()`, links `tenancies.tenant_user_id = auth.uid()`, and inserts `property_memberships` (`role = 'tenant'`, `status = 'active'`).
   - Owner can `cancel` or `reissue` (invalidating old token) at any time.

---

## 3. Complete Table-by-Table Access Matrix

| Table | Owner (`is_property_owner`) | Tenant (Own `tenancy_id` / `unit_id`) | Manager (Future, Default `{}`) | Unauthenticated |
| :--- | :--- | :--- | :--- | :---: |
| `users` | `SELECT/UPDATE` own row | `SELECT/UPDATE` own row | `SELECT/UPDATE` own row | **DENY** |
| `owner_memberships` | `SELECT/INSERT/UPDATE` own | **DENY** | **DENY** | **DENY** |
| `property_memberships` | `SELECT/INSERT/UPDATE/DELETE` own property | `SELECT` own membership row | `SELECT` own membership row | **DENY** |
| `tenant_invitations` | `SELECT/INSERT/UPDATE` own property | **DENY** (accept via `RPC` only) | Optional `INSERT` if permitted | **DENY** |
| `properties` | `SELECT/INSERT/UPDATE` own | `SELECT` active/historical assigned property | `SELECT` if permitted | **DENY** |
| `floors` | `SELECT/INSERT/UPDATE/DELETE` own | `SELECT` own unit's floor | `SELECT` if permitted | **DENY** |
| `units` | `SELECT/INSERT/UPDATE/DELETE` own | `SELECT` own `tenancies.unit_id` | `SELECT` if permitted | **DENY** |
| `residents` | `SELECT/INSERT/UPDATE/DELETE` own | `SELECT` own row (`auth_user_id = auth.uid()`) | Optional if permitted | **DENY** |
| `tenancies` | `SELECT/INSERT/UPDATE` own | `SELECT` where `tenant_user_id = auth.uid()` | Optional if permitted | **DENY** |
| `meters` | `SELECT/INSERT/UPDATE/DELETE` own | `SELECT` submeter on own `unit_id` | `SELECT` if permitted | **DENY** |
| `meter_readings` | `SELECT/INSERT/UPDATE` own | `SELECT` own submeter where `is_published_to_tenant = TRUE` | Optional `INSERT` if permitted | **DENY** |
| `recharges` | `SELECT/INSERT/UPDATE/DELETE` own | **DENY** | **DENY** | **DENY** |
| `tariff_slabs` | `SELECT/INSERT/UPDATE/DELETE` own | **DENY** (sees computed line items on published bill) | **DENY** | **DENY** |
| `charge_items` / `allocations` / `emergency_allocations` | `SELECT/INSERT/UPDATE/DELETE` own | **DENY** | **DENY** | **DENY** |
| `billing_cycles` / `bill_generation_jobs` | `SELECT/INSERT/UPDATE` own | `SELECT` cycle header for own published bills | Optional draft prep | **DENY** |
| `bill_results` | `SELECT/INSERT/UPDATE` own (locked/published protected by trigger) | `SELECT` where `tenancy_id` belongs to `auth.uid()` AND `bill_status IN ('published','partially_paid','paid')` | Optional `SELECT` | **DENY** |
| `bill_line_items` / `bill_adjustments` / `bill_revisions` | `SELECT/INSERT` own | `SELECT` for own published `bill_result_id` | Optional `SELECT` | **DENY** |
| `payments` | `SELECT/INSERT/UPDATE` (corrections audited) | `SELECT` for own `bill_result_id` | Optional `INSERT` | **DENY** |
| `announcements` | `SELECT/INSERT/UPDATE/DELETE` own | `SELECT` where `is_published = TRUE` & property/unit matches | Optional `SELECT` | **DENY** |
| `notifications` | `SELECT/UPDATE (is_read)` own | `SELECT/UPDATE (is_read)` own (`recipient_user_id = auth.uid()`) | `SELECT/UPDATE` own | **DENY** |
| `personal_information` + PIM tables | `SELECT/INSERT/UPDATE/DELETE` own (`auth.uid() = user_id`) | **DENY** (Owner private vault) | **DENY** | **DENY** |
| `audit_logs` | `SELECT/INSERT` own property | **DENY** | **DENY** | **DENY** |
| `storage.objects` (`dpdc-bill-pdfs`, `dpdc-attachments`, `dpdc-backups`) | Owner path `owner/{property_id}/...` | `SELECT` only own `bill_result_id` PDF path | **DENY** | **DENY** |
