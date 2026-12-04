# DPDC Bill Manager 2.0 — Revised Data Migration & Verification Plan

**Project Root:** `D:\All APK\DPDC`  
**Core Rule:** Zero silent guessing, zero destructive deletes, and multi-dimensional verification beyond counts/sums.

---

## 1. Mandatory 8-Step Safe Migration Workflow

1. **Pre-Migration Backup (Mandatory):**
   - Execute `createFullBackup(db, localUserId, { backupType: 'local' })` and compute SHA-256 checksum before touching any schema or row. If online, also store an encrypted cloud backup snapshot.
2. **Explicit Identity Mapping (`dpdc_local_user_id` → `auth.uid()`):**
   - Inspect all distinct `user_id` values in Dexie and compare with the authenticated Supabase `auth.uid()`.
   - Any unverified or mismatched `user_id` is **flagged for explicit Owner confirmation** in an Identity Adoption Review dialog before re-keying.
3. **Property 1 Verification:**
   - Map existing `properties` rows to `owner_id = verifiedOwnerAuthUid` and create active `owner` entries in `property_memberships`.
4. **Owner-Reviewed Floor & Unit Mapping (No Guessing):**
   - Present existing `residents` and `meters` (`meter_type = 'sub'`) in a **Migration Review Report & Wizard**.
   - Owner explicitly confirms:
     - Floor creation (e.g., `2nd Floor`) and Unit/Flat labels (`Flat 2A`, `Flat 2B`, `Flat 2C`).
     - Resident-to-Unit mapping (`tenancies`).
     - Submeter-to-Unit mapping (`meters.unit_id`).
   - Any ambiguous or unassigned resident/submeter is flagged `UNMAPPED_REQUIRES_REVIEW` — never auto-guessed.
5. **Historical Bill, Reading & Payment Backfill:**
   - Backfill `property_id`, `unit_id`, `tenancy_id` on `bill_results`, `payments`, and `meter_readings` using verified cycle/meter/tenancy links.
   - Preserve `total_bill_paisa`, `snapshot_json`, `is_locked`, and `payment_date` unchanged.
6. **PIM, Audit Logs, Backups & Sync Preservation:**
   - Re-key verified `user_id` on `personal_information`, `information_categories`, `information_tags`, `information_attachments`, `attachment_blobs`, `audit_logs`, `backup_records`, and `sync_metadata` only after Step 2 Owner confirmation.
7. **Post-Migration Integrity Verification (Beyond Counts & Sums):**
   - **Record Count Parity:** Pre vs Post `COUNT(*)` per table.
   - **Financial Sum Parity:** `SUM(total_bill_paisa)` and `SUM(payments.amount_paisa)` per cycle and per property.
   - **UUID & Foreign-Key Integrity:** Zero dangling `property_id`, `unit_id`, `tenancy_id`, `meter_id`, or `bill_result_id` references.
   - **Snapshot JSON Parity:** Verify `snapshot_json` parses validly and matches `total_bill_paisa` on every locked `bill_results` row.
   - **Tenant Isolation Spot Check:** Verify `tenancy_id` on historical bills matches the confirmed resident's tenancy.
8. **Tested Rollback & Recovery Procedure:**
   - Rehearse restoring the pre-migration `dpdc-full-backup-*.json` into a clean test IndexedDB instance (and SQL rollback of new tables if needed) before running on live data.
