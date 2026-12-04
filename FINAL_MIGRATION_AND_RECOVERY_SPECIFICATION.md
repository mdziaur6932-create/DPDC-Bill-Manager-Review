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

## 4. Safe Rollback vs Forward-Fix Strategy (`v2.2`)

- **Pre- & Post-Migration Backups:** Capture both a pre-migration JSON/`pg_dump` backup AND an immediate post-migration verified backup.
- **PostgreSQL (`006`):** Strictly additive (`CREATE SCHEMA IF NOT EXISTS private`, `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).
- **Rollback Permitted Only Before Live Writes:** `006_rollback.sql` is permitted **only** in dry-run/staging or if **zero** post-migration user writes exist in new tables (verified by row-count guard). Once live post-migration records exist, destructive rollback is **forbidden** — use an additive **forward-fix migration** (`006b` / `007`).
- **Dexie (v2):** Re-import pre-migration JSON backup into clean IndexedDB if local upgrade fails before live writes.
