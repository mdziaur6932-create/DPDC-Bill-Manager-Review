# DPDC Bill Manager 2.0 — v3.9 Saga Transaction Boundary & Recovery

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.9` *(Extended by authoritative `v4.0/FINAL_V40_TRANSACTION_BOUNDARY_AND_CAS_SPEC.md` enforcing `FOR UPDATE` + non-downgrading CAS on fallback TX 2 — **SQL NOT EXECUTED**; Phase B1 NOT Approved)*

---

## 1. Atomicity Defect Found in v3.8

v3.8 claimed: *"DB rebind failure rolls back cleanly to `recovery_required`."*

**Why that is impossible inside one transaction:** When a PostgreSQL transaction rolls back, **every** `UPDATE` or `INSERT` executed inside that same transaction — including any attempt to set `state = 'recovery_required'` — is also rolled back!

---

## 2. Transaction-Boundary Architecture (Subtransaction Wrapper + TX 2 Fallback)

```
[Edge Function: rebind-replacement-identity]
  |
  +-- TX (Outer Wrapper RPC: private.execute_identity_rebind_saga)
        |-- Lock Saga row (FOR UPDATE) + verify state = 'new_identity_created'
        |-- [Subtransaction / SAVEPOINT: BEGIN ... EXCEPTION WHEN OTHERS]
        |     |-- 1. Update private.identity_replacement_sagas -> 'database_rebind_pending'
        |     |-- 2. Rebind public.property_memberships, public.tenancies, private.tenant_login_aliases
        |     |-- 3. Cancel old tenant_invitations + insert new invitation & activation_token_hash
        |     |-- 4. Insert public.audit_logs ('provisioning.identity_replaced')
        |     |-- 5. Update Saga -> 'database_rebind_completed', last_completed_step = 'database_rebind_completed'
        |     +-- (If any error: INNER SUBTRANSACTION ROLLS BACK cleanly!)
        |
        +-- EXCEPTION WHEN OTHERS (Outer TX catches rollback!)
              |-- Durably updates Saga -> state = 'recovery_required',
              |   last_completed_step = 'new_identity_created',
              |   resume_state = 'database_rebind_pending',
              |   last_error_code = SQLSTATE
              +-- Commits outer TX!
  |
  +-- (Fallback TX 2 if connection/RPC itself dropped):
        Edge Function catch block calls separate RPC private.mark_saga_recovery_required(...)
```

*(Note: The outer PL/pgSQL transaction and any separate Edge Function fallback RPC TX 2 are **never** described as one distributed transaction with external Auth calls.)*

---

## 3. Exact Behavioral Guarantees (1–7)

1. **Inside Rebind Subtransaction:** Only PostgreSQL rebind operations (`property_memberships`, `tenancies`, `tenant_login_aliases`, `tenant_invitations`, `audit_logs`, and Saga state update) execute.
2. **When Rebind Fails:** The inner subtransaction rolls back 100% of partial membership/tenancy/invitation writes.
3. **Durable Failure Recording:** The outer PL/pgSQL `EXCEPTION` handler commits `state = 'recovery_required'` (and if the DB connection itself dropped, Edge Function fallback TX 2 records `recovery_required`).
4. **`last_completed_step` & `resume_state`:** Set deterministically to `last_completed_step = 'new_identity_created'` and `resume_state = 'database_rebind_pending'`.
5. **Retry Deduplication:** Retrying the rebind RPC uses `FOR UPDATE` on the Saga row + `UNIQUE` constraints on `property_memberships(property_id, user_id, role)` and `tenant_invitations` cancellation-before-insert, preventing duplicate records.
6. **Concurrent Owner Serialization:** `SELECT ... FROM private.identity_replacement_sagas WHERE id = p_saga_id FOR UPDATE` + `uniq_active_identity_replacement` serializes concurrent Owner retries.
7. **Uncertain Transaction Outcome:** If the Edge Function times out waiting for the rebind RPC, recovery **inspects the Saga row first** (`state`, `last_completed_step`, `resume_state`): if `database_rebind_completed` already committed, it advances to `email_dispatch_pending` without re-running DB rebind!
