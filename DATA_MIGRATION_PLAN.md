# DPDC Bill Manager 2.0 — Backward-Compatible Data Migration Plan

**Objective:** Upgrade existing single-property 1.0 local (Dexie) and cloud (PostgreSQL) records into the 2.0 multi-property hierarchy **without losing a single reading, bill, payment, PIM note, or audit log**.

---

## 1. Non-Destructive Migration Sequence

1. **Mandatory Pre-Migration Backup:**
   - Automatically trigger `createFullBackup(db, userId, { backupType: 'local' })` (and cloud backup if online) before applying Dexie schema v2 migration or backfill scripts.
2. **Identify Current Owner Account:**
   - Map the existing workspace `user_id` to `owner_memberships` and create a `property_memberships` (`role = 'owner'`, `status = 'active'`) entry for every existing `properties` row.
3. **Map Initial Property 1:**
   - Existing `properties` rows are preserved with their original UUIDs (`owner_id = user_id`). If a user has no property row yet, create default `Property 1` only when explicitly onboarding.
4. **Safe Floor & Flat/Unit Mapping (No Guessing):**
   - Create an idempotent **Migration Review Wizard** for existing data:
     - If an existing property already has submeters/residents, present them to the Owner to confirm Floor (e.g., `2nd Floor`) and Unit/Flat labels (`Flat 2A`, `Flat 2B`, `Flat 2C`) rather than guessing names silently.
     - Generate a **Migration Review Report** listing any unassigned submeters or residents without dates so the Owner confirms mappings before committing.
5. **Tenancy & Submeter Linkage:**
   - Convert confirmed `submeter_assignments` + `residents` pairs into `tenancies` (`status = 'active'` if `move_out_date` is null, `'ended'` otherwise) and link `meters.unit_id`.
6. **Associate Historical Readings, Cycles, Bills & Payments:**
   - Backfill `property_id` on `bill_results`, `payments`, and `meter_readings` by joining through `billing_cycles.property_id` and `meters.property_id`.
   - Set `bill_results.source_type = 'automatic'` and `bill_status = CASE WHEN is_locked THEN 'published' ELSE 'calculated' END` (preserving exact `total_bill_paisa` and `snapshot_json`).
7. **Preserve PIM, Audit Logs, Backups & Sync State:**
   - Existing `personal_information`, `information_attachments`, `attachment_blobs`, `audit_logs`, `backup_records`, and `sync_metadata` remain untouched and readable.

---

## 2. Rollback & Recovery Strategy

- **Local Dexie:** Because `createFullBackup` runs prior to migration, any failed migration can restore from the pre-migration JSON snapshot into a clean DB version.
- **PostgreSQL:** SQL migrations (`006+`) use additive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` and `CREATE TABLE IF NOT EXISTS` with reversible `DOWN` scripts for new tables, never dropping 1.0 columns until verified.
- **Verification Gate:** After migration, run automated parity checks verifying `COUNT(*)` and `SUM(total_bill_paisa)` before vs after migration match 100%.
