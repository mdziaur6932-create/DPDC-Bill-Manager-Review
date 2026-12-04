# DPDC Bill Manager 2.0 — Database Schema Proposal (Backward-Compatible)

**Design Principle:** Reuse existing 25 tables (`001`–`005`) wherever possible, add new hierarchy/billing/notification tables via forward-only migrations (`006+`), keep UUID primary keys, enforce strict foreign keys, and **never cascade-delete finalized financial records**.

---

## 1. Entity Reuse vs New Tables

| Logical Entity | Status | Table Name & Strategy |
| :--- | :--- | :--- |
| **Profiles** | Reuse & Extend | `public.users` (or alias view `profiles`), add `default_role`, `phone` |
| **Owner Memberships** | **New Table** | `public.owner_memberships` (`id`, `user_id` FK `users`, `owner_group_name`, `status`, timestamps) |
| **Property Memberships & Roles** | **New Table** | `public.property_memberships` (`id`, `property_id` FK `properties`, `user_id` FK `users`, `role` `'owner'|'tenant'|'manager'`, `permissions_json`, `status` `'active'|'inactive'|'pending'`, `granted_by`) |
| **Tenant Invitations** | **New Table** | `public.tenant_invitations` (`id`, `property_id`, `unit_id`, `tenancy_id`, `invited_email`, `invited_phone`, `token_hash` UNIQUE, `status` `'pending'|'accepted'|'cancelled'|'expired'`, `expires_at`, `accepted_by_user_id`, `created_by`) |
| **Properties** | Reuse & Extend | `public.properties` (add `owner_id` FK `users` backfilled from `user_id`) |
| **Floors** | **New Table** | `public.floors` (`id`, `user_id`, `property_id` FK `properties` RESTRICT/CASCADE, `name`, `floor_number`, `sort_order`, `is_active`, `deleted_at`) |
| **Units / Flats** | **New Table** | `public.units` (`id`, `user_id`, `property_id` FK `properties`, `floor_id` FK `floors`, `unit_number`, `label`, `occupancy_status` `'occupied'|'vacant'|'maintenance'`, `is_active`, `deleted_at`) |
| **Tenancies** | **New Table** | `public.tenancies` (`id`, `user_id` [owner], `property_id`, `unit_id`, `resident_id` FK `residents`, `tenant_user_id` FK `users` NULLABLE, `status` `'pending'|'active'|'ended'`, `move_in_date`, `move_out_date`, `move_in_reading`, `move_out_reading`, `deleted_at`) + partial unique index preventing two concurrent `'active'` tenancies on same `unit_id` |
| **Residents** | Reuse & Extend | `public.residents` (add nullable `auth_user_id` FK `users(id)`) |
| **Meters** | Reuse & Extend | `public.meters` (add nullable `unit_id` FK `units(id)`, `floor_id` FK `floors(id)`) |
| **Meter Readings** | Reuse & Extend | `public.meter_readings` (add `property_id`, `is_published_to_tenant`) |
| **Recharges** | Reuse | `public.recharges` (already has `property_id`, `main_meter_id` from `003`) |
| **Billing Cycles** | Reuse & Extend | `public.billing_cycles` (expand `status` check to include `'pending_approval'|'approved'|'published'|'voided'`, add `approved_by`, `approved_at`, `published_by`, `published_at`) |
| **Bill Generation Jobs** | **New Table** | `public.bill_generation_jobs` (`id`, `user_id`, `property_id`, `billing_cycle_id`, `mode` `'automatic'|'manual'`, `status`, `summary_json`, `created_by`, `created_at`) |
| **Tenant Bills** | Reuse & Extend | `public.bill_results` (add `property_id`, `unit_id`, `tenancy_id`, `tenant_user_id`, `source_type` `'automatic'|'manual'`, `bill_status` `'draft'|'calculated'|'pending_approval'|'approved'|'published'|'partially_paid'|'paid'|'voided'`, `published_at`, `published_by`, `current_revision_number`, `void_reason`, `voided_at`, `voided_by`) |
| **Bill Line Items** | **New Table** | `public.bill_line_items` (`id`, `user_id`, `bill_result_id` FK `bill_results` RESTRICT, `item_type`, `description`, `quantity`, `unit_rate_paisa`, `amount_paisa`, `sort_order`) |
| **Bill Adjustments** | **New Table** | `public.bill_adjustments` (`id`, `user_id`, `bill_result_id`, `adjustment_type` `'credit'|'debit'|'discount'|'surcharge'`, `amount_paisa`, `reason`, `created_by`, `created_at`) |
| **Bill Revisions** | **New Table** | `public.bill_revisions` (`id`, `user_id`, `bill_result_id` FK `bill_results`, `revision_number`, `previous_snapshot_json`, `new_snapshot_json`, `previous_total_paisa`, `new_total_paisa`, `reason`, `revised_by`, `created_at`) |
| **Payments** | Reuse & Extend | `public.payments` (add `property_id`, `tenancy_id`, `recorded_by`, `status` `'recorded'|'corrected'|'reversed'`, `corrected_payment_id`, `correction_reason`) |
| **Announcements** | **New Table** | `public.announcements` (`id`, `user_id`, `property_id`, `target_unit_id` NULLABLE, `title`, `body`, `is_published`, `published_at`, `created_by`, `deleted_at`) |
| **Notifications** | **New Table** | `public.notifications` (`id`, `recipient_user_id`, `property_id`, `event_type`, `title`, `message`, `entity_type`, `entity_id`, `is_read`, `read_at`, `created_at`) |
| **Audit Logs** | Reuse & Extend | `public.audit_logs` (add `property_id`, `actor_user_id`, `actor_role`; keep immutable trigger!) |
| **Sync Metadata Drift Fix** | Alter `001` Check | Update `sync_metadata` `CHECK` constraints to allow `'restore'`, `'permanent_delete'`, and `'failed'` matching TypeScript |

---

## 2. Foreign Key & Deletion Protection Rules

- **No Cascade Delete on Finalized Financials:** Change `bill_results`, `payments`, `bill_revisions`, `bill_line_items` foreign keys to `ON DELETE RESTRICT` on `billing_cycles`, `properties`, `units`, and `tenancies` so deleting a parent cannot silently wipe historical financial records.
- **Required Indexes:** Add indexes on `owner_id`, `property_id`, `unit_id`, `tenant_user_id`, `tenancy_id`, `meter_id`, `billing_cycle_id`, `bill_result_id`, `created_at`, and `status` across all new and extended tables.
