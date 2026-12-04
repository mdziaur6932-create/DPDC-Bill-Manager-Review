# DPDC Bill Manager 2.0 — Final Migration & Recovery Specification

**Project Root:** `D:\All APK\DPDC`  
**Core Rule:** Zero silent guessing, zero destructive deletes, and full multi-layer integrity + rollback verification.

---

## 1. Pre-Migration Backup, Encryption & Key Recovery

1. **Pre-Migration Local & Cloud Backup:**
   - Before running Dexie v2 or SQL `006`, generate a full JSON backup via `createFullBackup(db, userId, { backupType: 'local' })` with SHA-256 checksum.
   - For encrypted PIM backups (`AES-256-GCM + PBKDF2`), the Owner must confirm and store their recovery passphrase offline **before** migration (`cryptoService.ts` never stores passphrases; lost passphrases cannot be recovered).
2. **Clean Database Restore Rehearsal:**
   - Rehearse restoring the pre-migration backup JSON into a separate clean IndexedDB test database and verify all 1.0 records, PIM attachments (`attachment_blobs`), `audit_logs`, and `sync_metadata` load cleanly before migrating live data.

---

## 2. Explicit Identity Mapping (`dpdc_local_user_id` → `auth.uid()`)

1. Scan all Dexie tables for distinct `user_id` values (`dpdc_local_user_id` vs `session.user.id`).
2. **Never assume equality:** If `localUserId !== auth.uid()` and Dexie holds existing 1.0 rows, present an **Identity Adoption Review** screen showing exact record counts per table (`properties`, `meters`, `residents`, `bill_results`, `payments`, `personal_information`, `audit_logs`) and require explicit Owner confirmation before re-keying `user_id` to `auth.uid()`.
3. Unverified or multi-user mismatches are flagged `UNVERIFIED_IDENTITY` and blocked from auto-migration.

---

## 3. Owner-Reviewed Property 1 Mapping & Integrity Verification

1. **No Guessing:** Owner reviews and confirms `floors` (`2nd Floor`), `units` (`Flat 2A`, `Flat 2B`, `Flat 2C`), `tenancies` (resident → unit), and `meters.unit_id` (submeter → unit) in a Migration Review Report.
2. **Post-Migration Verification Gates:**
   - Pre/post `COUNT(*)` parity across all 25 existing tables.
   - Financial sum parity: `SUM(total_bill_paisa)` and `SUM(payments.amount_paisa)` per cycle and property.
   - Composite FK & UUID integrity: zero orphaned `property_id`, `unit_id`, `tenancy_id`, `meter_id`, or `bill_result_id`.
   - `snapshot_json` parse & total parity check on every locked `bill_results` row.
   - Regression fixture check: Person 1 `৳744.42`, Person 2 `৳1,055.50`, Person 3 `৳465.71`, Total `৳2,265.63`.

---

## 4. Rollback Strategy

- **PostgreSQL (`006`):** Strictly additive (`CREATE SCHEMA IF NOT EXISTS private`, `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`). A paired `006_rollback.sql` drops only newly added `006` tables/columns/functions (including `private.tenant_login_aliases`) without touching 1.0 data.
- **Dexie (v2):** Re-import pre-migration JSON backup into clean IndexedDB if any local upgrade step fails.
