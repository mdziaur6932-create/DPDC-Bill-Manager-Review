# DPDC Bill Manager 2.0 — Final Phase A Review Report

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.3` (Updated with Dual Auth, Deadlock Resolution & Final Security Hardening)  
**Status:** Read-Only Architecture & Security Hardening Complete — **Phase B1 NOT Started (Awaiting Explicit Owner Approval)**

---

## 1. Summary of Remaining Issues Resolved in This Final Package

1. **`SECURITY DEFINER` Function Hardening & Naming Alignment:**
   - Fixed **`SET search_path = ''`** (empty search path) with full schema-qualification (`public.*`, `auth.*`, `pgcrypto.*`), revoked unnecessary `CREATE` on `public` from `PUBLIC`, `REVOKE ALL ... FROM PUBLIC`, explicit `GRANT EXECUTE ... TO authenticated`, strict NULL/UUID validation, and `EXCEPTION` safe-deny handling.
   - Renamed `is_active_tenant_of_tenancy()` to **`public.can_access_tenancy(p_tenancy_id UUID)`** so the name accurately reflects authorized access to both active and own historical ended tenancies (`property_memberships.status IN ('active', 'historical')`), while strictly blocking any other tenant's tenancy.
2. **Dual Authentication Architecture (User ID + Password & Verified Gmail + Password):**
   - Both login methods authenticate the **single canonical `auth.users.id`** via Supabase Email/Password Auth (no Google OAuth, no second Auth user, no second password store).
   - Method A (`User ID + Password`) resolves `private.tenant_login_aliases` via a protected `tenant-username-login` Edge Function (holding `service_role` server-side only, never in client/native bundles) with rate-limiting, lockout, generic errors, and zero enumeration. See `FINAL_AUTHENTICATION_AND_DUAL_LOGIN_SPECIFICATION.md`.
2. **Single Authoritative Owner Authorization (`property_memberships`):**
   - `public.property_memberships` (`role = 'owner'`, `status = 'active'`) is the **sole authoritative source** of property ownership.
   - Legacy `properties.owner_id` is retained only for backward compatibility and kept in sync via trigger/RPC; **if `properties.owner_id` and `property_memberships` conflict, `is_property_owner()` returns `FALSE` (DENY)** — never auto-granting ownership.
3. **Elimination of Global Account Role Authorization:**
   - Removed `account_type`, `default_role`, and `account_role` from authorization. A single `public.users` account may simultaneously be `owner` on Property 1, `tenant` on Property 2, and `manager` on Property 3 — resolved strictly per-property from `public.property_memberships`.
4. **Tenant Bill Identity Integrity (`bill_results`):**
   - Enforced composite/relational consistency between `bill_results.(property_id, unit_id, tenancy_id, tenant_user_id)` and `public.tenancies`, plus a `BEFORE UPDATE` trigger blocking any change to `tenancy_id` or `tenant_user_id` once `bill_status` reaches `'published'`, `'partially_paid'`, or `'paid'`.
5. **Single Audited Append-Only Payment Ledger:**
   - Resolved the `payment_corrections` vs `payments.status` discrepancy by standardizing on **`public.payments` as an immutable append-only financial ledger** (`entry_type IN ('payment', 'reversal', 'adjustment')`, `parent_payment_id`, `reason`, `recorded_by`), protected by `trg_immutable_payments` (blocking ordinary `UPDATE`/`DELETE`) and modified only via `SECURITY DEFINER` RPC `public.record_payment_correction()`.
6. **Hardened Tenant Invitation RPC (`accept_tenant_invitation`):**
   - Atomic `SELECT ... FOR UPDATE` row-locking against concurrent acceptance, `status = 'pending'`, `expires_at > NOW()`, single-use `SHA-256(raw_token)` lookup (raw token never logged), email verification, unit/property/tenancy consistency check, and active-tenancy conflict guard.
7. **Validated Manager Permission Schema:**
   - Strict JSONB allowlist schema where only explicit JSON boolean `true` grants a non-sensitive permission, malformed/missing keys `DENY`, and sensitive Owner-only keys (`approve_bill`, `publish_bill`, `revise_bill`, `void_bill`, `delete_property`, `manage_tariffs`) are hard-blocked.
8. **Database-Level Hierarchy & Relationship Constraints:**
   - Composite FKs `(id, property_id)` across `floors`, `units`, `meters`, `tenancies`, and `billing_cycles` to prevent cross-property mismatches at the PostgreSQL constraint layer.
9. **Private Storage & Signed URL Security:**
   - Private buckets (`dpdc-attachments`, `dpdc-backups`, `dpdc-bill-pdfs`), short-lived signed URLs (e.g. `60s`), object-path authorization preventing ID guessing, and Owner-only write/delete.
10. **Phase B1 / B2 / C Sequencing:**
    - Split Phase B into **B1 (Database Foundation — default-deny for Tenants)** and **B2 (Security Validation & Rollback Rehearsal)** before Phase C enables Auth binding, Dexie isolation, and invitation acceptance.
