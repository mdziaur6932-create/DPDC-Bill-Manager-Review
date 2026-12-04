# DPDC Bill Manager 2.0 — Revised Owner–Tenant Architecture

**Project Root:** `D:\All APK\DPDC`  
**Core Decisions Preserved:** Same App (Owner & Tenant), Both Manual & Automatic Billing (Owner review/approval before publish), Gradual Rollout (Property 1 first, no hardcoded limits).

---

## 1. Revised Identity & Session Architecture

```text
App Startup (UserContext / SessionResolver)
 ├── Mode 1: Authenticated Cloud Session (Supabase Auth)
 │    ├── activeAuthUserId = session.user.id (authoritative auth.uid())
 │    ├── Resolve public.users + property_memberships + active tenancies
 │    ├── Role Resolution:
 │    │    ├── Has active 'owner' membership -> Owner Shell + Owner Services
 │    │    ├── Has active 'tenant' membership (and no owner role) -> Tenant Shell (strictly scoped)
 │    │    └── Has no active membership -> Safe "No Active Property / Pending Invitation" Screen
 │    └── Account-Switch / Sign-Out Guard:
 │         └── On signOut or auth.uid() change -> purge previous user's cached tenant/owner rows in Dexie (after checking unsynced queue)
 └── Mode 2: Local-Only Offline Owner Mode (No Supabase session / unconfigured .env)
      ├── Uses dpdc_local_user_id from localStorage (Owner-only local workspace)
      └── Cannot access Tenant portal or multi-device cloud sync until authenticated & identity-mapped
```

---

## 2. Explicit Identity Mapping Process (`dpdc_local_user_id` → `auth.uid()`)

Because `dpdc_local_user_id` (generated randomly in `src/app/UserContext.tsx`) is **not** equal to Supabase `auth.uid()`, the upgrade MUST **never** assume they match:

1. **Discovery:** Compare `localStorage.getItem('dpdc_local_user_id')`, distinct `user_id` values present across Dexie tables (`properties`, `meters`, `bill_results`, `personal_information`, etc.), and the authenticated `session.user.id` (`public.users.id`).
2. **Verification Gate:**
   - If `localUserId === auth.uid()` and `public.users` row exists → **Verified Match**.
   - If `localUserId !== auth.uid()` and Dexie contains local 1.0 records under `localUserId` → **Unverified Identity Mismatch**. Display an explicit **Identity Adoption Review** screen to the Owner showing record counts per table and asking whether to adopt/re-key those local records to `auth.uid()` (after taking a mandatory pre-migration JSON backup).
   - Never auto-adopt local records onto a Tenant account or an unrelated Owner account.

---

## 3. Repository & Service-Level Authorization

- Every Dexie repository call in `src/database/` will pass through an `AuthorizationContext` (`actorUserId`, `activeRole`, `authorizedPropertyIds`, `authorizedTenancyIds`) rather than relying on hidden UI menus.
- Tenant sessions are **never** permitted to execute Owner write operations (create/edit bills, readings, tariffs, recharges, properties, floors, units, or payments) even offline.

---

## 4. Preserved 1.0 Engine & Modules

- `src/modules/calculations/engine.ts`, `lrm.ts`, `tariff.ts` remain untouched (integer paisa, Strict LRM, anti-double-counting emergency credit, Section 10 fixture `৳744.42 / ৳1,055.50 / ৳465.71 = ৳2,265.63`).
- `Personal Information Manager (PIM)`, `Reports & Exports`, `Audit Logs`, `Full Backup`, and `Offline Sync` remain intact and Owner-scoped.
