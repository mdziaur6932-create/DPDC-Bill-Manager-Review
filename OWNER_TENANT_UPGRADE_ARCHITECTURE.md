# DPDC Bill Manager 2.0 — Owner–Tenant Upgrade Architecture

**Project Root:** `D:\All APK\DPDC`  
**Core Principle:** **One Application (`SAME APP`)** with backend-enforced **Role-Based Access Control**, preserving all existing Phase 1–14 modules, the integer-paisa calculation engine, and offline-first Dexie + Supabase sync.

---

## 1. High-Level Multi-Property Hierarchy

```text
User (Supabase auth.users / public.profiles)
 ├── Owner Role (via owner_memberships)
 │    └── Properties (unlimited; Property 1 first, Properties 2–N gradual)
 │         ├── Floors (configurable, unlimited)
 │         │    └── Units / Flats (configurable, unlimited)
 │         │         ├── Tenancies (pending / active / ended; move-in/move-out)
 │         │         └── Assigned Submeter(s)
 │         ├── Main Meters (1 or more per property)
 │         │    ├── Recharge Records
 │         │    └── Main Meter Readings
 │         ├── Tariff Slabs (property-scoped, effective-dated)
 │         ├── Billing Cycles (property + main meter scoped)
 │         │    ├── Submeter Readings
 │         │    ├── Charge Items (Fixed & Extra)
 │         │    ├── Bill Generation Jobs (Automatic) / Manual Bills
 │         │    ├── Tenant Bills (Draft → Calculated → Pending Approval → Approved → Published → Partially Paid → Paid / Voided)
 │         │    ├── Bill Revisions & Adjustments (Audited, non-destructive)
 │         │    └── Payments & Receipts
 │         └── Announcements & Audit Logs
 └── Tenant Role (via property_memberships + tenancies)
      └── Scoped strictly to own active/authorized Tenancy, Unit, Submeter, Published Bills, Payments, Announcements & Notifications
```

---

## 2. Same-App Authentication & Role Resolution Flow

1. **Unified Auth Entry (`AuthGate` / `UserContext`):**
   - Replaces the static `dpdc_local_user_id`-only context with a dual-mode session resolver:
     - **Authenticated Cloud Session (Supabase Auth):** `userId = session.user.id`. Resolves `profiles`, `owner_memberships`, and `property_memberships` (`owner` | `tenant` | `manager`).
     - **Offline / Local-Only Owner Mode:** Preserved for single-device offline usage when Supabase is unconfigured or user has not signed in yet, explicitly flagged as `local_offline_owner`.
   - **Account-Switching & Logout Isolation:**
     - Local Dexie queries are scoped by `(workspace_user_id)` and on `signOut` / account switch, cached tenant/owner tables for the previous authenticated user are cleared from IndexedDB (unless unsynced local-owner migration is pending, which prompts/migrates safely).
2. **Role-Specific Routing & Shell (`AppShell.tsx`):**
   - **Owner Shell:** Overview (`OwnerDashboard`), Properties, Floors & Flats, Tenants & Invitations, Meters, Recharges, Billing (Automatic & Manual + Approvals/Revisions), Payments, Reports, PIM, Backup & Sync, Settings.
   - **Tenant Shell:** Dashboard (`TenantDashboard`), My Flat, My Meter, My Bills, Payment History, Announcements, Settings.
   - **Zero Client-Only Trust:** Every route guard is backed by repository-level permission checks (`authorizationService.ts`) AND Supabase PostgreSQL RLS policies.

---

## 3. Dual Billing Engine (Automatic + Manual) & Revision Architecture

- **Automatic Billing:** Reuses the existing `src/modules/calculations/engine.ts` (`calculateBillingCycle`), `tariff.ts`, and `lrm.ts` unchanged! Wraps it in `billGenerationService.ts` to produce `tenant_bills` (`source_type = 'automatic'`, `status = 'calculated'`), requiring Owner review (`Pending Approval` → `Approved` → `Published`).
- **Manual Billing:** New `manualBillingService.ts` creates `tenant_bills` (`source_type = 'manual'`) with explicit `bill_line_items`, `bill_adjustments`, `created_by`, `adjustment_reason`, and `status = 'draft'` → `Approved` → `Published`. Never silently overwrites automatic bills.
- **Published Bill Revisions:** Once `published`, a bill row's financial snapshot is immutable. Editing creates a new `bill_revisions` record + new `version_number` / superseding revision link, logs an audit entry, and emits an in-app `notification` to the Tenant.

---

## 4. Gradual Rollout Strategy (Property 1 First)

- No hardcoded property, floor, unit, or meter limits anywhere in schema or UI.
- **Property Selector** in Owner Dashboard & Reports (`All Properties` vs single `property_id`) ensures Property 1 (1 main meter, 3 second-floor flats, 3 tenants, 3 submeters) operates cleanly in isolation, while Properties 2–5+ can be onboarded later without schema or code changes.
