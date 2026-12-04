# DPDC Bill Manager 2.0 — v3.7 Auth User Discovery & Idempotency

**Project Root:** `D:\All APK\DPDC`  
**Document Version:** `3.7` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Uncertain `createUser()` Failure & Deterministic Correlation

If `auth.admin.createUser()` succeeds remotely in GoTrue but the Edge Function times out before saving `new_auth_user_id` into `private.identity_replacement_sagas`, blindly retrying `createUser()` risks errors or duplicate accounts.

### Deterministic Correlation Design
- Every `createUser()` call embeds server-only **`app_metadata`**: `{ dpdc_saga_id: sagaId, dpdc_saga_gen: generation }` (never `user_metadata`, which is user-editable).
- Recovery compares: `saga_id`, `generation`, exact normalized Gmail (`LOWER(BTRIM(email))`), and Auth `id`.
- **Primary Discovery Mechanism:** A privileged `SECURITY DEFINER` lookup RPC (`private.find_auth_user_by_saga_correlation(p_email, p_saga_id, p_gen)`, `SET search_path = ''`, `GRANT EXECUTE TO service_role` only, returning only `(matched_auth_user_id, match_count)` per `FINAL_V38_AUTH_LOOKUP_RPC_SECURITY_SPEC.md`) querying `auth.users` directly *(Phase B1 live verification gate: confirm `postgres` read access to `auth.users`)*, with full-pagination `auth.admin.listUsers` fallback if needed.

---

## 2. Deterministic Decision Matrix Across All 7 Lookup Outcomes

| Discovery Outcome | Exact System Action | Creates Another Auth User? |
| :--- | :--- | :---: |
| **1. Exactly 1 matching user (`email` + `dpdc_saga_id` + `dpdc_saga_gen` match)** | Persist `new_auth_user_id` on Saga, advance to `new_identity_created`, resume DB rebind TX. | **No** |
| **2. Zero matching users (complete lookup succeeded)** | Safe to execute `createUser()` once under `FOR UPDATE` + `uniq_active_identity_replacement`. | **Yes (first/only)** |
| **3. Multiple possible matches** | Transition Saga to `permanently_failed`, emit security alert; manual DBA/Owner inspection required. | **No** |
| **4. Auth lookup unavailable (error/5xx)** | Stay in `recovery_required`; return retryable `503`. | **No** |
| **5. Pagination incomplete (`listUsers` truncated)** | Treat as inconclusive -> stay in `recovery_required`; **never** treat incomplete pagination as "0 matches". | **No** |
| **6. Matching email belongs to unrelated account (`dpdc_saga_id` missing or mismatched)** | **HALT IMMEDIATELY** -> `permanently_failed`; never hijack, link, or overwrite an unrelated account. | **No** |
| **7. Second Owner retries simultaneously** | `FOR UPDATE` on `identity_replacement_sagas` + `uniq_active_identity_replacement` rejects second caller with `409 Conflict`. | **No** |
