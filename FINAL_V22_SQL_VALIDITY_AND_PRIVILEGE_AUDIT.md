# DPDC Bill Manager 2.0 — SQL Validity, Payment Ledger & Private Schema Privilege Audit (v2.2)

**Project Root:** `D:\All APK\DPDC`  
**Mode:** Documentation-Only Specification (No SQL migration created or executed).

---

## 1. Valid PostgreSQL Payment Ledger Constraints & Triggers

*(Corrected from v2.1: partial unique indexes MUST be created with `CREATE UNIQUE INDEX ... WHERE`, never as table-level `UNIQUE (...) WHERE`.)*

```sql
-- Valid Payment Ledger Check Constraints (Conceptual Specification for Phase B1)
ALTER TABLE public.payments
  ADD CONSTRAINT chk_payment_entry_type
    CHECK (entry_type IN ('payment', 'reversal', 'adjustment')),
  ADD CONSTRAINT chk_payment_signed_amount
    CHECK (
      (entry_type = 'payment'    AND amount_paisa > 0) OR
      (entry_type = 'reversal'   AND amount_paisa < 0) OR
      (entry_type = 'adjustment' AND amount_paisa <> 0)
    ),
  ADD CONSTRAINT chk_payment_reversal_reason
    CHECK (
      entry_type = 'payment'
      OR (parent_payment_id IS NOT NULL AND length(trim(reason)) >= 3)
    );

-- Valid PostgreSQL Partial Unique Index (prevents duplicate reversal of same payment)
CREATE UNIQUE INDEX uniq_single_reversal_per_payment
  ON public.payments (parent_payment_id)
  WHERE entry_type = 'reversal' AND deleted_at IS NULL;
```

### Parent-Child & Reversal-of-Reversal Integrity (`trg_validate_payment_ledger`)
- **`entry_type = 'payment'`:** `parent_payment_id` may be `NULL` (initial payment) or reference a reversed payment (replacement payment).
- **`entry_type = 'reversal'`:** `parent_payment_id` MUST reference an existing row where `parent.entry_type = 'payment'` (prevents **reversal of a reversal**), `parent.bill_result_id = NEW.bill_result_id`, `parent.property_id = NEW.property_id`, and `NEW.amount_paisa = -parent.amount_paisa`.
- **Concurrent Correction Locking:** `public.record_payment_correction()` acquires `SELECT ... FOR UPDATE` on both the target `public.payments` row and parent `public.bill_results` row before inserting the reversal + optional replacement payment, preventing concurrent double-reversals and guaranteeing `SUM(amount_paisa)` never double-counts.
- **Immutability:** `trg_immutable_payments` (`BEFORE UPDATE OR DELETE`) rejects ordinary `UPDATE`/`DELETE` on `public.payments`.

---

## 2. Private Schema Privilege Audit (`private.tenant_login_aliases`)

Naming a schema `private` does **not** automatically secure it unless PostgREST and PostgreSQL grants are explicitly restricted:

1. **PostgREST Configuration:** Verify Supabase Project Settings → API → **Exposed schemas** lists `public` (and `graphql_public` if used) and **never** includes `private`.
2. **Explicit Privilege Revocation & Least-Privilege Grants:**
```sql
CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA private TO service_role;
GRANT SELECT, INSERT, UPDATE ON private.tenant_login_aliases TO service_role;
```
3. **Edge Function Access:** Only server-side Edge Functions (`tenant-username-login`, `provision-tenant-account`, `complete-first-login-password-change`) use `SUPABASE_SERVICE_ROLE_KEY` from Supabase Edge Runtime secrets to query `private.tenant_login_aliases` — zero service-role credentials ever enter React, Vite, PWA, Capacitor APK/AAB, or Tauri EXE bundles.
4. **Enumeration Prevention:** `public.check_username_available(p_username TEXT)` (`SECURITY DEFINER`, `SET search_path = ''`, `GRANT EXECUTE TO authenticated` only — Owner-checked) returns only a boolean `{ available }`, never emails or user IDs.
