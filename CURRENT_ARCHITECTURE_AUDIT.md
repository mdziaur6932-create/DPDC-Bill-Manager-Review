# DPDC Bill Manager 2.0 — Current Architecture Audit (Phase A)

**Project Root:** `D:\All APK\DPDC`  
**Audit Date:** 2026-12-04  
**Scope:** Read-only repository inspection (no source code, schema, or build modified).

---

## 1. Executive Summary

DPDC Bill Manager 1.0 is an offline-first React + TypeScript + Vite + Tailwind CSS application packaged for **Web/PWA** (`vite-plugin-pwa`), **Android** (Capacitor 9, `com.dpdc.billmanager`), and **Windows Desktop** (Tauri v2, NSIS/MSI). It currently operates as a **single-workspace, single-user-role** system where all 25 Dexie/IndexedDB tables and 25 Supabase PostgreSQL tables are scoped solely by a creator `user_id`.

To support **Multi-Property Owner–Tenant 2.0** (same app, role-based Owner & Tenant experiences, Floor → Unit/Flat → Tenancy hierarchy, manual & automatic billing with approval/publication/revisions, and strict multi-tenant RLS), several foundational gaps in identity, data modeling, sync isolation, and authorization must be addressed.

---

## 2. Verified Current Technology Stack

| Layer | Verified Implementation | Source |
| :--- | :--- | :--- |
| Frontend | React `18.3.1`, TypeScript `5.7.2`, Vite `6.0.7`, Tailwind CSS `3.4.17` | `package.json` |
| Routing & UI | `react-router-dom` `HashRouter`, `lucide-react`, `recharts`, custom `src/components/ui.tsx` | `src/app/App.tsx`, `src/app/AppShell.tsx` |
| Local DB | Dexie `4.0.11` (`dpdc_electricity_pim_db`, 25 tables) | `src/database/db.ts` |
| Validation | `zod` `3.24.1` | `src/types/schemas.ts` |
| Cloud Backend | `@supabase/supabase-js` `2.120.0`, 5 SQL migrations (`001`–`005`), 25 tables, 2 private Storage buckets (`dpdc-attachments`, `dpdc-backups`) | `database/migrations/` |
| Calculation Engine | Integer paisa + Strict Largest Remainder Method (LRM) + progressive tariff slabs + immutable snapshot JSON | `src/modules/calculations/` |
| Cross-Platform | Capacitor 9 (`capacitor.config.ts`, `nativeBridge.ts`), Tauri v2 (`src-tauri/tauri.conf.json`, `desktopBridge.ts`) | Root & `src-tauri/` |
| Testing | Vitest `2.1.8` (46 passed, 1 skipped `live_supabase.test.ts`), Playwright `1.65.2` (1 E2E passed) | `tests/` |

---

## 3. Existing Routes & Module Mapping

- **Billing & Property (12 routes):** `/`, `/properties`, `/meters`, `/residents`, `/billing-cycles`, `/readings`, `/recharges`, `/tariffs`, `/charges`, `/calculations`, `/payments`, `/reports`.
- **PIM (10 routes):** `/pim`, `/pim/new`, `/pim/edit/:id`, `/pim/categories`, `/pim/favourites`, `/pim/pinned`, `/pim/recent`, `/pim/attachments`, `/pim/recycle-bin`, `/pim/backup`.
- **System (3 routes):** `/sync`, `/audit-logs`, `/settings`.

---

## 4. Critical Architectural Gaps for 2.0 Upgrade

1. **Identity & Session Disconnect (`src/app/UserContext.tsx` & `src/services/authService.ts`):**
   - `UserContext.tsx` generates a random `dpdc_local_user_id` in `localStorage` and **never updates** to the authenticated Supabase `auth.uid()`.
   - `SupabaseSyncTransport` pushes records with `user_id: userId` (from `UserContext`), which will fail Supabase RLS (`auth.uid() = user_id`) unless `userId === auth.uid()`.
   - `signOutAccount()` does **not** clear or isolate user-specific Dexie caches, creating a cross-account data exposure risk if two users share a browser/device.
2. **Flat Property Model (No Floors or Units/Flats):**
   - `properties` exists, and `meters`, `residents`, `submeter_assignments`, `billing_cycles`, and `tariff_slabs` reference `property_id`.
   - However, there are **no `floors` or `units` tables**, and `charge_items`, `bill_results`, `payments`, and `personal_information` lack direct `property_id` scoping.
3. **No Tenant Auth Binding or Invitations:**
   - `residents` is purely a landlord-managed contact entity (`name`, `phone`, `email`, `move_in_date`, `move_out_date`) with no `auth_user_id`, no `property_memberships`, and no secure single-use invitation workflow.
4. **Single-Owner RLS (`auth.uid() = user_id`):**
   - All 25 PostgreSQL tables enforce `auth.uid() = user_id`. A Tenant (or future Manager) has zero RLS path to read their own `bill_results`, `payments`, `meter_readings`, or `announcements`.
5. **Billing Lifecycle & Revisions:**
   - `BillingCycleStatus` already includes `'draft' | 'readings_pending' | 'ready_for_calculation' | 'calculated' | 'awaiting_review' | 'finalized' | 'closed'`, and `bill_results` has `is_locked` + DB trigger `trg_immutable_bill_results`.
   - Missing: `published` status, **Manual Billing** workflow (`bill_line_items`, `bill_adjustments`), **Published Bill Revision** (`bill_revisions` / `parent_bill_result_id` / `superseded_by_id`), and `bill_generation_jobs`.
6. **Notifications & Announcements:**
   - No `announcements` or `notifications` tables exist in Dexie or PostgreSQL.
7. **Minor SQL/TS Drift (`sync_metadata`):**
   - SQL `001` restricts `sync_metadata.operation` to `('upsert', 'delete')` and `sync_status` to `('pending', 'synced', 'conflict')`, whereas TS uses `'restore'`, `'permanent_delete'`, and `'failed'`.
8. **Cross-Platform Native Bridges:**
   - `desktopBridge.ts` (`saveDesktopFileWithDialog`) and `nativeBridge.ts` (`saveAndShareFile`) exist but are not wired into report/backup UI pages (which use browser `Blob` + `window.open().print()`).
   - Git repository is not currently initialized (`.git` absent in `D:\All APK\DPDC`).
