# DPDC Bill Manager 2.0 — Final Security Gap & Resolution Report + Test Specification

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.3` (Read-Only Architecture & Test Specification)

---

## 1. Security Gaps Resolved

| # | Gap Identified | Resolution Applied |
| :---: | :--- | :--- |
| **G1** | `SECURITY DEFINER` search_path & privilege hygiene | Upgraded all helpers to **`SET search_path = ''`**, fully schema-qualified every table/type/function (`public.*`, `auth.uid()`, `pg_catalog.encode`, `extensions.digest`), revoked `CREATE` on `public` from `PUBLIC`, `REVOKE ALL ON FUNCTION ... FROM PUBLIC`, explicit `GRANT EXECUTE ... TO authenticated`. |
| **G2** | Trusting JWT email claim alone | `accept_tenant_invitation` and Tenant activation now query **`auth.users` directly** (`email_confirmed_at IS NOT NULL` AND `LOWER(email) = LOWER(invited_email)`), preventing unverified email or JWT-stale email bypasses. |
| **G3** | Payment ledger signed amount constraints | Added strict `CHECK` constraints on `public.payments`: `(entry_type = 'payment' AND amount_paisa > 0) OR (entry_type = 'reversal' AND amount_paisa < 0) OR (entry_type = 'adjustment' AND amount_paisa <> 0)`, plus `UNIQUE (parent_payment_id) WHERE entry_type = 'reversal'` to prevent duplicate reversals. |
| **G4** | Historical Tenant access after move-out | Defined explicit `property_memberships.status IN ('active', 'historical')` policy: on move-out, `tenancies.status = 'ended'` and `property_memberships.status = 'historical'`, preserving read-only access to **own** historical published bills & payments while blocking active-only announcements/writes and blocking Tenant B's records. |
| **G5** | Invitation RPC phase consistency (B1/B2/C) | Clarified: **B1** creates tables/helpers with Tenant RLS + `accept_tenant_invitation` **disabled/default-deny**; **B2** tests security boundaries in isolated test DB; **C** enables Auth binding, Edge Function `tenant-username-login`, Dexie purge, `accept_tenant_invitation`, and live multi-account tests **before** Phase F Tenant UI. |
| **G6** | Username login without second password store | `tenant-username-login` Edge Function resolves `private.tenant_login_aliases` → verified `auth.users.email` → authenticates against the **same** `auth.users.id` via `signInWithPassword`. Zero client `service_role` exposure. |

---

## 2. Mandatory Security & Dual-Login Test Matrix (17 Required Cases)

| ID | Test Case | Expected Outcome |
| :---: | :--- | :--- |
| **T01** | **User ID + Password Login (Method A)** | Returns valid Supabase session; `session.user.id` equals canonical `auth.users.id`. |
| **T02** | **Gmail + Password Login (Method B)** | Returns valid Supabase session; `session.user.id` equals **identical** `auth.users.id` as T01. |
| **T03** | **Duplicate User ID Prevention** | `private.tenant_login_aliases` rejects duplicate `normalized_username` (case-insensitive) at DB level. |
| **T04** | **Unverified Gmail Rejection** | Login/activation fails with generic error / unverified gate when `email_confirmed_at IS NULL`. |
| **T05** | **Wrong Password & Generic Error** | Both Method A and Method B return generic `"Invalid login credentials"` (never disclosing if alias/email exists). |
| **T06** | **Brute-Force / Rate-Limit Protection** | After 5 failed attempts on `tenant-username-login`, `locked_until` triggers HTTP `429`/lockout. |
| **T07** | **Temporary Password & Mandatory Change** | First login with `must_change_password = TRUE` blocks dashboard until password is updated and prior sessions revoked. |
| **T08** | **Password Reset & Lost User ID Recovery** | Reset email sent only to verified Gmail; Owner never sees new password; recovery returns generic response. |
| **T09** | **Invitation Expiry & Replay Prevention** | Expired or already-accepted `token_hash` is rejected; raw token never appears in `audit_logs`. |
| **T10** | **Concurrent Invitation Acceptance** | Two simultaneous calls with same token: `FOR UPDATE` allows 1 success, 1 rejection. |
| **T11** | **Suspended Tenant Rejection** | `status = 'suspended'` alias + `'inactive'` membership blocks both Edge Function login and RLS queries. |
| **T12** | **Cross-Property & Cross-Tenant Isolation** | Owner A cannot read Owner B; Tenant A cannot read Tenant B's bills, readings, or PDFs. |
| **T13** | **Historical Tenant Bill Access** | Moved-out Tenant A (`tenancies.status = 'ended'`, `membership = 'historical'`) reads own old bills, denied Tenant B's new bills on same unit. |
| **T14** | **Multi-Role User Across Properties** | Same `auth.users.id` acts as Owner on Property 1 and Tenant on Property 2 without privilege bleed. |
| **T15** | **Zero `service_role` Key in Client/Native Bundles** | Bundle grep across `dist/`, `android/`, and `src-tauri/target/` finds zero `service_role` keys. |
| **T16** | **No Username-to-Email Enumeration** | `private.tenant_login_aliases` is unreachable via anon/authenticated PostgREST API; `check_username_available` returns boolean only. |
| **T17** | **Payment Ledger Constraints & Reversal** | Negative `payment`, positive `reversal`, or duplicate `reversal` fails DB `CHECK`/unique constraint. |
