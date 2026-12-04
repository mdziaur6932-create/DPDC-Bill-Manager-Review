# DPDC Bill Manager 2.0 — Final Payment & Invitation Security Specification

**Project Root:** `D:\All APK\DPDC`

---

## 1. Audited Append-Only Payment Ledger (`public.payments`)

To resolve the prior discrepancy (`payment_corrections` vs `payments.status`), **`public.payments` itself is standardized as an immutable append-only financial ledger**:

- **New Columns on `public.payments` (`006`):**
  - `property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE RESTRICT`
  - `tenancy_id UUID REFERENCES public.tenancies(id) ON DELETE RESTRICT`
  - `entry_type TEXT NOT NULL DEFAULT 'payment' CHECK (entry_type IN ('payment', 'reversal', 'adjustment'))`
  - `parent_payment_id UUID REFERENCES public.payments(id) ON DELETE RESTRICT`
  - `reason TEXT NOT NULL DEFAULT ''`
  - `recorded_by UUID REFERENCES public.users(id)`
- **Constraints & Immutability (`v2.2` Valid PostgreSQL):**
  - `CHECK ((entry_type = 'payment' AND amount_paisa > 0) OR (entry_type = 'reversal' AND amount_paisa < 0) OR (entry_type = 'adjustment' AND amount_paisa <> 0))` — strictly enforces positive payments, negative reversals, and non-zero adjustments.
  - Partial Unique Index (valid PostgreSQL syntax): `CREATE UNIQUE INDEX uniq_single_reversal_per_payment ON public.payments (parent_payment_id) WHERE entry_type = 'reversal' AND deleted_at IS NULL;` — prevents duplicate reversal of the same original payment.
  - Trigger `trg_validate_payment_ledger` enforces parent-child consistency (`reversal` must target `entry_type = 'payment'` on same `bill_result_id` & `property_id` with `amount_paisa = -parent.amount_paisa`, preventing reversal-of-reversal).
  - `CHECK (entry_type = 'payment' OR (parent_payment_id IS NOT NULL AND length(trim(reason)) >= 3))` — every reversal/adjustment MUST reference the original payment and carry an audit reason.
  - **Trigger `trg_immutable_payments` (`BEFORE UPDATE OR DELETE`):** Blocks ordinary `UPDATE` and `DELETE` on `public.payments` unconditionally, preserving all original payment records forever.
- **Controlled RPC `public.record_payment_correction(p_original_payment_id UUID, p_new_amount_paisa BIGINT, p_reason TEXT)`:**
  - `SECURITY DEFINER`, `SET search_path = ''`, schema-qualified `public.*` objects, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated`.
  - Verifies `public.is_property_owner(orig.property_id)` (Tenants denied).
  - Locks both target `payments` and `bill_results` rows via `SELECT ... FOR UPDATE` to prevent concurrent double-reversals.
  - Inserts a `'reversal'` row (`-orig.amount_paisa`) and, if `p_new_amount_paisa > 0`, inserts a new `'payment'` row, then updates `bill_results.bill_status` (`partially_paid` / `paid`) and logs `payments.correct` in `public.audit_logs`.
- **Balance Reconciliation:** `paid_paisa = COALESCE(SUM(amount_paisa), 0)` for `bill_result_id` (`deleted_at IS NULL`); `outstanding_paisa = GREATEST(0, total_bill_paisa - paid_paisa)`.

---

## 2. Secure Tenant Invitation RPC (`public.accept_tenant_invitation`)

- **Table `public.tenant_invitations`:**
  - `id UUID PK`, `property_id UUID`, `unit_id UUID`, `tenancy_id UUID`, `invited_email TEXT NOT NULL`, `token_hash TEXT NOT NULL UNIQUE`, `status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'cancelled', 'expired'))`, `expires_at TIMESTAMPTZ NOT NULL`, `accepted_by_user_id UUID`, `accepted_at TIMESTAMPTZ`, `created_by UUID NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- **Token Security:**
  - Owner generates 32 random bytes (`crypto.getRandomValues`), sends raw token to Tenant out-of-band, and stores **only `SHA-256(raw_token)`** in `token_hash`. Raw tokens are **never** stored in DB or written to `audit_logs`.
- **Atomic Acceptance Transaction (`public.accept_tenant_invitation(p_raw_token TEXT)`):**
  - `SECURITY DEFINER`, `SET search_path = ''` (all objects schema-qualified), owned by `postgres`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated` *(enabled in **Phase C**, NOT Phase B1)*.
  - Validates `auth.uid() IS NOT NULL` and `p_raw_token` non-empty.
  - **Verified Gmail Check (Never JWT Alone):** Queries `SELECT email, email_confirmed_at FROM auth.users WHERE id = auth.uid()` directly and rejects if `email_confirmed_at IS NULL` OR `LOWER(email) <> LOWER(invited_email)` (prevents unverified-email or email-change bypass).
  - Locks matching row with `SELECT * FROM public.tenant_invitations WHERE token_hash = pg_catalog.encode(extensions.digest(p_raw_token, 'sha256'), 'hex') FOR UPDATE` (prevents concurrent double-acceptance; pre-migration check must verify `pgcrypto` is installed in `extensions` schema via `pg_extension`).
  - Verifies `status = 'pending'` AND `expires_at > NOW()` (otherwise updates `'expired'` if past expiry and raises safe error).
  - Verifies `tenancies` row matches `(property_id, unit_id)` and has no conflicting active `tenant_user_id` already bound (`tenancy.tenant_user_id IS NULL OR tenancy.tenant_user_id = auth.uid()`).
  - Atomically updates `tenant_invitations` (`status = 'accepted'`, `accepted_by_user_id = auth.uid()`, `accepted_at = NOW()`), binds `tenancies.tenant_user_id = auth.uid()` and `residents.auth_user_id = auth.uid()`, inserts `property_memberships` (`role = 'tenant'`, `status = 'active'`), activates `private.tenant_login_aliases` (`status = 'active'`), and logs `invitations.accept` (without raw token).
- **Owner Cancellation & Reissue:** Owner RPC marks old pending row `'cancelled'` before issuing a new `token_hash` with fresh `expires_at`.
