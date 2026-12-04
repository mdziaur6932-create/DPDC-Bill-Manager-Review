# DPDC Bill Manager 2.0 — v2.4 Invitation Token SQL Validity Audit

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `2.4` (Documentation-Only SQL Audit — No Migration Created or Executed)

---

## 1. Critical SQL Bug Identified (`pgcrypto` Schema Assumption)

In `v2.1`–`v2.3` (`FINAL_PAYMENT_AND_INVITATION_SECURITY.md`), the invitation token hash expression was written as:
`pgcrypto.encode(pgcrypto.digest(p_raw_token, 'sha256'), 'hex')`

**Why this is invalid:**
1. **`pgcrypto` is an extension name, NOT a PostgreSQL schema.** Calling `pgcrypto.digest()` or `pgcrypto.encode()` fails with `ERROR: schema "pgcrypto" does not exist` unless a custom schema named `pgcrypto` was manually created.
2. **`encode(bytea, text)` is a PostgreSQL built-in function in `pg_catalog`**, not part of `pgcrypto`.
3. Per official Supabase PostgreSQL documentation, extensions like `pgcrypto` are typically installed into the **`extensions`** schema (`extensions.digest(...)`), whereas `001_initial_schema.sql` executed `CREATE EXTENSION IF NOT EXISTS "pgcrypto";` without `WITH SCHEMA`, so the target database may have `pgcrypto` in `extensions` or `public`.

---

## 2. Mandatory Pre-Migration Verification (Required Before Migration `006`)

Because the exact installed extension schema in the live target database is not assumed from documentation alone, **Phase B1 must run this verification query first**:
```sql
SELECT e.extname, n.nspname AS installed_schema
FROM pg_catalog.pg_extension e
JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname = 'pgcrypto';
```
- If `installed_schema = 'extensions'` (Supabase default), use:
  `pg_catalog.encode(extensions.digest(p_raw_token, 'sha256'), 'hex')`
- Or ensure `pgcrypto` is installed/located consistently in `extensions` and schema-qualify `extensions.digest(...)` + `pg_catalog.encode(...)` inside `SET search_path = ''` functions.

---

## 3. Verified `accept_tenant_invitation(p_raw_token TEXT)` Security Checklist

1. **Function Header:** `SECURITY DEFINER SET search_path = ''`, owned by `postgres`, `REVOKE ALL ON FUNCTION ... FROM PUBLIC`, `GRANT EXECUTE ON FUNCTION ... TO authenticated` (enabled in **Phase C**).
2. **Auth & Gmail Verification:** Query `auth.users` directly (`SELECT email, email_confirmed_at FROM auth.users WHERE id = auth.uid()`); reject if `auth.uid() IS NULL`, `email_confirmed_at IS NULL`, or `LOWER(email) <> LOWER(inv.invited_email)`.
3. **Token Hash & Concurrency:** Compute SHA-256 hex digest using verified `pg_catalog.encode(<verified_schema>.digest(p_raw_token, 'sha256'), 'hex')` and lock row via `SELECT ... FROM public.tenant_invitations WHERE token_hash = ... FOR UPDATE`.
4. **Expiry & Single-Use:** Require `inv.status = 'pending'` AND `inv.expires_at > pg_catalog.now()`.
5. **Transaction Atomicity:** All updates (`tenant_invitations`, `tenancies`, `residents`, `property_memberships`, `private.tenant_login_aliases`, `audit_logs` without raw token) run in one PostgreSQL transaction; any failure rolls back cleanly.
