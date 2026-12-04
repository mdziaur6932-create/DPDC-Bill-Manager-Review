# DPDC Bill Manager 2.0 — Role & Permission Matrix

**Enforcement Layers:**
1. **PostgreSQL RLS** (authoritative cloud enforcement)
2. **Service / Repository Guards** (local Dexie + pre-flight enforcement)
3. **UI Navigation & Route Guards** (UX presentation only — never sole security)

---

## 1. Permission Matrix

| Capability / Resource | Owner (Own Properties) | Tenant (Own Active Tenancy) | Manager (Future-Ready, Default: None) | Unauthenticated |
| :--- | :---: | :---: | :---: | :---: |
| **Properties:** Create / Edit / Archive | Allow | Deny | Deny (Optional View) | Deny |
| **Properties:** Access another Owner's property | **Deny** | **Deny** | **Deny** | Deny |
| **Floors & Units (Flats):** Create / Edit / Archive | Allow | View Own Unit Only | Optional View | Deny |
| **Tenant Invitations:** Create / Cancel / Reissue | Allow | Accept Own Token Only | Optional Invite | Deny |
| **Tenancies:** Assign / Move-in / Move-out | Allow | View Own Active/Historical | Optional Manage | Deny |
| **Meters (Main & Sub):** Create / Edit / Replace | Allow | View Own Assigned Submeter | Optional View | Deny |
| **Meter Readings:** Create / Correct | Allow | View Own Published/Authorized | Optional Entry | Deny |
| **Recharges & Tariffs & Charges:** Manage | Allow | **Deny** | **Deny** | Deny |
| **Billing:** Automatic Calculate / Manual Create / Draft Edit | Allow | **Deny** | Optional Draft Prep | Deny |
| **Billing:** Approve / Publish / Void / Revise Published | **Allow (Final Authority)** | **Deny** | **Deny** | Deny |
| **Bills:** View Published Bill & Line Items & Download PDF | Allow (Own Properties) | **Allow (Own Bills Only)** | Optional View | Deny |
| **Bills:** View another Tenant's / Flat's bills | Allow (Own Properties) | **Deny** | **Deny** | Deny |
| **Payments:** Record / Correct (Audited) / Mark Paid | Allow | **Deny** | Optional Record | Deny |
| **Payments:** View Own Payment History & Outstanding | Allow | **Allow (Own Only)** | Optional View | Deny |
| **Announcements:** Create / Edit / Target Property or Unit | Allow | View Addressed Only | Optional View | Deny |
| **Notifications:** View Own Notifications / Mark Read | Allow | Allow (Own Only) | Allow (Own Only) | Deny |
| **Personal Information Manager (PIM):** Private Owner Vault | Allow (Own Only) | **Deny** (or strictly own separate vault if enabled, never Owner's) | **Deny** | Deny |
| **Audit Logs:** View | Allow (Own Properties) | **Deny** | **Deny** | Deny |
| **Audit Logs:** Update / Delete | **Deny (Immutable)** | **Deny (Immutable)** | **Deny** | Deny |

---

## 2. Manager Role Scoping Design (Future-Ready, Disabled by Default)

`property_memberships.permissions_json` will support explicit granular scopes (`can_view_reports`, `can_enter_readings`, `can_prepare_draft_bills`, `can_record_payments`, `can_manage_tenants`) with `default = {}` (zero permissions). Sensitive operations (`approve_bill`, `publish_bill`, `revise_bill`, `void_bill`, `delete_property`, `manage_tariffs`) remain **Owner-only**.
