# DPDC Bill Manager 2.0 — v4.0 Transaction Boundary & Non-Downgrading CAS Spec

**Document Version:** `4.0` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)

---

## 1. Fallback TX 2 Timeout & Non-Downgrade Protection

When an Edge Function calls the rebind RPC (`TX 1`) and experiences an HTTP/connection timeout, `TX 1` may still have committed `database_rebind_completed` (or the Saga may even have progressed to `email_dispatch_pending` / `activation_pending` / `completed`).

### Mandatory Fallback TX 2 (`private.mark_saga_recovery_required`) Rules
1. **Row Lock First:** Acquire `SELECT state, generation, last_completed_step FROM private.identity_replacement_sagas WHERE id = p_saga_id FOR UPDATE;`.
2. **Strict Compare-and-Set (CAS):**
   ```sql
   -- SPECIFICATION-ONLY — NOT EXECUTED
   UPDATE private.identity_replacement_sagas
   SET state = 'recovery_required',
       last_completed_step = 'new_identity_created',
       resume_state = 'database_rebind_pending',
       last_error_code = p_error_code,
       updated_at = pg_catalog.now()
   WHERE id = p_saga_id
     AND generation = p_expected_generation
     AND state IN ('new_identity_created', 'database_rebind_pending');
   ```
3. **Non-Downgrade Guarantee:** If `FOUND` is `FALSE` because `state` is already `database_rebind_completed`, `email_dispatch_pending`, `new_email_verification_pending`, `activation_pending`, `completed`, or `permanently_failed`, TX 2 **makes zero modifications** and returns `{ downgraded: false, current_state, last_completed_step }`.

---

## 2. Scenario Matrix

| Scenario | TX 1 Outcome | Fallback TX 2 Behavior | Resulting Saga State | Retry / Idempotency |
| :--- | :--- | :--- | :--- | :--- |
| **1. Clean Success** | Commits `database_rebind_completed` | Not called | `database_rebind_completed` (`resume_state = NULL`) | `idempotency_key` deduplicates |
| **2. Inner Subtransaction Rollback** | Outer TX catches `EXCEPTION` and commits `recovery_required` | If called, CAS matches `0` rows (already `recovery_required`) | `recovery_required` (`resume_state = 'database_rebind_pending'`) | Owner retries rebind idempotently |
| **3. Edge Function Timeout (TX 1 Actually Committed)** | `database_rebind_completed` committed | `FOR UPDATE` sees `database_rebind_completed` -> CAS updates `0` rows (non-downgrade!) | `database_rebind_completed` preserved | Next step resumes `email_dispatch_pending` |
| **4. Edge Function Timeout (TX 1 Actually Rolled Back / Dropped)** | `state` remains `new_identity_created` | CAS matches `new_identity_created` -> sets `recovery_required` | `recovery_required` (`resume_state = 'database_rebind_pending'`) | Owner retries rebind safely |
| **5. Concurrent Duplicate Request** | Serialized by `FOR UPDATE` + `uniq_active_identity_replacement` | Second worker sees updated state or `409 Conflict` | Single consistent transition | Zero duplicate memberships/invites |
