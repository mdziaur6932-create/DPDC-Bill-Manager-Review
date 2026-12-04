# DPDC Bill Manager 2.0 — Final Phase B Execution Plan (B1 → B2 → C)

**Current Status:** Phase A Finalization Complete — **Phase B is NOT approved yet.**

---

## 1. Phase B1 — Database Foundation (No Tenant UI / No Tenant Access)
- **Deliverables:**
  - SQL migration `database/migrations/006_phase_b1_multi_property_security_foundation.sql`:
    - Additive tables: `owner_memberships`, `property_memberships`, `floors`, `units`, `tenancies`, `tenant_invitations`, `private.tenant_login_aliases`, `bill_generation_jobs`, `bill_line_items`, `bill_adjustments`, `bill_revisions`, `announcements`, `notifications`.
    - Additive columns & composite FKs on `users`, `properties`, `residents`, `meters`, `meter_readings`, `billing_cycles`, `bill_results`, `payments`, `audit_logs`.
    - `sync_metadata` `CHECK` constraint fix (`'restore'`, `'permanent_delete'`, `'failed'`) and `payments` signed `amount_paisa` ledger constraints.
    - Immutability triggers (`trg_immutable_payments`, `trg_lock_bill_tenant_identity`) & `ON DELETE RESTRICT` on finalized financials.
    - Hardened `SECURITY DEFINER` helpers (`SET search_path = ''`, schema-qualified: `is_property_owner`, `can_access_tenancy`, `is_authorized_manager`).
    - Baseline Owner RLS policies + **default-deny for Tenant access** (Tenant RLS and `accept_tenant_invitation` execution remain disabled/unexposed in B1).
  - Dexie v2 additive schema in `src/database/db.ts` + backward-compatible `src/types/database.ts`.

## 2. Phase B2 — Security & Migration Validation Gate
- **Required Tests Before Proceeding to Phase C:**
  1. SQL `006` migration dry run + `006_rollback.sql` rehearsal.
  2. Existing Owner cloud-access & Local-only Owner mode regression.
  3. Cross-owner isolation test (`Owner A` vs `Owner B`).
  4. Cross-tenant default-deny test (`Tenant` denied in B1; `can_access_tenancy` active & historical tenancy tests).
  5. `SECURITY DEFINER` helper function hardening tests (`SET search_path = ''`, `REVOKE PUBLIC`, conflicting `owner_id` = `DENY`, malformed Manager JSON = `DENY`).
  6. `record_payment_correction`, `payments` `CHECK` constraints, and `accept_tenant_invitation` (verified Gmail in `auth.users`, expiry, concurrency) tests in isolated test DB.
  7. Existing Vitest suite + Section 10 regression fixture (`৳744.42 / ৳1,055.50 / ৳465.71 = ৳2,265.63`).

## 3. Phase C — Dual Auth, Identity Adoption, Dexie Isolation & Live Multi-Account Testing
- Only **after B1 and B2 pass 100%**:
  - Bind `UserContext` to `auth.uid()`, deploy `tenant-username-login` & `provision-tenant-account` Edge Functions (with `service_role` server-side only), implement Identity Adoption Review (`dpdc_local_user_id` → `auth.uid()`), implement logout/account-switch Dexie cache purge, wire `authorizationService.ts` repository guards, apply `007_phase_c_tenant_rls_and_storage.sql`, and run all 17 Dual Auth & RLS tests (`T01`–`T17`) **before** enabling Tenant UI (Phase F).
