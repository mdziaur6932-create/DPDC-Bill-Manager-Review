# DPDC Bill Manager 2.0 — Revised Database Schema & Migration Design

**Project Root:** `D:\All APK\DPDC`  
**Baseline:** Existing 25 tables in `database/migrations/001`–`005` + `src/database/db.ts`.

---

## 1. Key Schema Corrections Applied

1. **Canonical Profile Table:** Keep `public.users` (`001_initial_schema.sql` L17) — do **not** create a duplicate `profiles` table. Add `phone TEXT NOT NULL DEFAULT ''` and `account_role TEXT NOT NULL DEFAULT 'owner' CHECK (account_role IN ('owner', 'tenant', 'manager'))`.
2. **Authoritative Access Table:** `public.property_memberships` is the single authoritative per-property role & permission table (`owner`, `tenant`, `manager` with `permissions_json DEFAULT '{}'::JSONB` so Manager has **zero** default permissions). `public.owner_memberships` stores Owner-account metadata only.
3. **Full Hierarchy (`Owner → Properties → Floors → Units → Tenancies`):**
   - Multiple properties per Owner (`properties.owner_id`).
   - Multiple floors per Property (`public.floors`).
   - Multiple units/flats per Floor (`public.units`).
   - Multiple main meters per Property (`meters.property_id`, `meter_type = 'main'`).
   - Submeters linked optionally to `unit_id` and `parent_meter_id`.
   - `public.tenancies` binds `(property_id, unit_id, resident_id, tenant_user_id)` with `status IN ('pending', 'active', 'ended')`, `move_in_date`, `move_out_date`, `move_in_reading`, `move_out_reading`, and a partial unique index preventing concurrent `'active'` tenancies on the same `unit_id`.
4. **Historical Tenancy Isolation:** Every `bill_results` row records `tenancy_id` and `tenant_user_id` at generation/publication time. Former Tenant A (`tenancy_1`) cannot access Tenant B's (`tenancy_2`) bills on the same unit.
5. **Billing Cycle vs Bill Status Consistency:**
   - `billing_cycles.status`: `'draft' | 'readings_pending' | 'ready_for_calculation' | 'calculated' | 'awaiting_review' | 'approved' | 'published' | 'finalized' | 'closed' | 'voided'`.
   - `bill_results.bill_status`: `'draft' | 'calculated' | 'pending_approval' | 'approved' | 'published' | 'partially_paid' | 'paid' | 'voided'`.
   - `bill_results.source_type`: `'automatic' | 'manual'`.
6. **Published Bill Immutability & Revisions:** Keep `trg_immutable_bill_results` blocking direct mutation when `is_locked = TRUE`. Revisions create an audited row in `public.bill_revisions` (`bill_result_id`, `revision_number`, `previous_snapshot_json`, `new_snapshot_json`, `reason`, `revised_by`, `created_at`) and update a controlled `current_revision_number` via a `SECURITY DEFINER` RPC.
7. **Payment Correction & Reversal:** Extend `public.payments` with `property_id`, `tenancy_id`, `recorded_by`, `status IN ('recorded', 'corrected', 'reversed')`, `corrected_payment_id`, `correction_reason`.
8. **Notifications & Announcements:** Add `public.announcements` (property/unit scoped) and `public.notifications` (recipient-scoped).
9. **`sync_metadata` Drift Fix:** Alter `public.sync_metadata` `CHECK` constraints in Migration `006`:
   - `operation IN ('upsert', 'delete', 'restore', 'permanent_delete')`
   - `sync_status IN ('pending', 'synced', 'conflict', 'failed')`

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o{ owner_memberships : "has"
    users ||--o{ property_memberships : "has role in"
    properties ||--o{ property_memberships : "grants access"
    properties ||--o{ floors : "contains"
    floors ||--o{ units : "contains"
    properties ||--o{ meters : "owns"
    units ||--o{ meters : "assigned submeter"
    units ||--o{ tenancies : "occupied via"
    residents ||--o{ tenancies : "holds"
    users ||--o{ tenancies : "tenant_user_id"
    properties ||--o{ tenant_invitations : "invites to"
    units ||--o{ tenant_invitations : "for unit"
    properties ||--o{ billing_cycles : "scoped to"
    meters ||--o{ billing_cycles : "main_meter_id"
    billing_cycles ||--o{ bill_generation_jobs : "runs"
    billing_cycles ||--o{ bill_results : "produces"
    tenancies ||--o{ bill_results : "billed to"
    bill_results ||--o{ bill_line_items : "itemized by"
    bill_results ||--o{ bill_adjustments : "adjusted by"
    bill_results ||--o{ bill_revisions : "revised by"
    bill_results ||--o{ payments : "paid via"
    properties ||--o{ announcements : "publishes"
    users ||--o{ notifications : "receives"
```

---

## 3. Table-by-Table Migration Plan (Forward-Only SQL `006` & Dexie v2)

| Table | Action | Key Columns / Constraints Added |
| :--- | :--- | :--- |
| `users` | `ALTER` | `phone`, `account_role` |
| `owner_memberships` | `CREATE` | `id`, `user_id`, `business_name`, `status` |
| `property_memberships` | `CREATE` | `id`, `property_id`, `user_id`, `role`, `permissions_json DEFAULT '{}'`, `status`, `UNIQUE(property_id, user_id, role)` |
| `floors` | `CREATE` | `id`, `user_id`, `property_id`, `name`, `floor_number`, `sort_order`, `is_active`, `deleted_at` |
| `units` | `CREATE` | `id`, `user_id`, `property_id`, `floor_id`, `unit_number`, `label`, `occupancy_status`, `is_active`, `deleted_at` |
| `residents` | `ALTER` | `auth_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL` |
| `tenancies` | `CREATE` | `id`, `user_id`, `property_id`, `unit_id`, `resident_id`, `tenant_user_id`, `status`, `move_in_date`, `move_out_date`, `move_in_reading`, `move_out_reading`, `deleted_at` |
| `tenant_invitations` | `CREATE` | `id`, `property_id`, `unit_id`, `tenancy_id`, `invited_email`, `token_hash UNIQUE`, `status`, `expires_at`, `accepted_by_user_id`, `created_by` |
| `meters` | `ALTER` | `floor_id`, `unit_id` (nullable FKs) |
| `meter_readings` | `ALTER` | `property_id`, `is_published_to_tenant BOOLEAN DEFAULT FALSE` |
| `billing_cycles` | `ALTER` | Expand `status` check; add `approved_by`, `approved_at`, `published_by`, `published_at` |
| `bill_generation_jobs` | `CREATE` | `id`, `user_id`, `property_id`, `billing_cycle_id`, `mode`, `status`, `summary_json`, `created_by` |
| `bill_results` | `ALTER` | `property_id`, `unit_id`, `tenancy_id`, `tenant_user_id`, `source_type`, `bill_status`, `published_at`, `published_by`, `current_revision_number`, `void_reason`; change parent FKs to `ON DELETE RESTRICT` |
| `bill_line_items` | `CREATE` | `id`, `user_id`, `bill_result_id` (`RESTRICT`), `item_type`, `description`, `quantity`, `unit_rate_paisa`, `amount_paisa`, `sort_order` |
| `bill_adjustments` | `CREATE` | `id`, `user_id`, `bill_result_id` (`RESTRICT`), `adjustment_type`, `amount_paisa`, `reason`, `created_by` |
| `bill_revisions` | `CREATE` | `id`, `user_id`, `bill_result_id` (`RESTRICT`), `revision_number`, `previous_snapshot_json`, `new_snapshot_json`, `previous_total_paisa`, `new_total_paisa`, `reason`, `revised_by` |
| `payments` | `ALTER` | `property_id`, `tenancy_id`, `recorded_by`, `status`, `corrected_payment_id`, `correction_reason`; change `bill_result_id` FK to `ON DELETE RESTRICT` |
| `announcements` | `CREATE` | `id`, `user_id`, `property_id`, `target_unit_id`, `title`, `body`, `is_published`, `published_at`, `deleted_at` |
| `notifications` | `CREATE` | `id`, `recipient_user_id`, `property_id`, `event_type`, `title`, `message`, `entity_type`, `entity_id`, `is_read`, `read_at` |
| `audit_logs` | `ALTER` | `property_id`, `actor_user_id`, `actor_role` (keep immutable trigger) |
| `sync_metadata` | `ALTER` | Update `operation` & `sync_status` `CHECK` constraints to include `'restore'`, `'permanent_delete'`, `'failed'` |
