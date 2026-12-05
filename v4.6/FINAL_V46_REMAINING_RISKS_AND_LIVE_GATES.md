# DPDC Bill Manager — v4.6 Remaining Risks & Live Gates

**Document Version:** `4.6` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Commit:** `535b46b3dcf2f7beb7eff5cb58fcc1bea2ee8367` (`v4.5`)

---

## 1. Open Pre-Implementation Live Verification Gates

Because `v4.6` is strictly documentation-only, the following runtime behaviors remain **NOT VERIFIED LIVE** and must be verified in staging before any production rollout or Phase B1 approval:

| Gate ID | Area | Required Live Verification | Current Status |
|---|---|---|---|
| **LG-01** | PostgreSQL Index Predicate & `pg_catalog` | Execute `pg_get_expr(indpred, indrelid)` and `pg_catalog.pg_index` / `pg_attribute` verification against the target PostgreSQL major version (`15`/`16`/`17`) to capture exact canonical predicate string. | **LIVE VERIFICATION REQUIRED** |
| **LG-02** | Lease Fencing & Bounded Renewal SQL | Execute `T367`–`T374` against real PostgreSQL transactions (`READ COMMITTED` / concurrent workers) to verify `pg_catalog.least(..., max_processing_deadline)`, 7-predicate completion CAS, and TX B rollback. | **LIVE VERIFICATION REQUIRED** |
| **LG-03** | Deno Edge Runtime WebCrypto | Deploy/run webhook handler on target Supabase Edge Runtime (Deno) and verify `crypto.subtle` HMAC verification, raw `Uint8Array` body handling, strict hex/base64 decoding, `-300s`/`+60s` timestamp skew, and `PREVIOUS_SECRET_EXPIRES_AT` rotation (`T381`–`T384`). | **LIVE VERIFICATION REQUIRED** |
| **LG-04** | Email Provider Webhook & Idempotency | Confirm exact provider signature format (e.g., Svix/Resend/Postmark), timestamp header, and whether downstream external API calls expose idempotency keys or reconciliation endpoints (`T375`–`T376`). | **LIVE VERIFICATION REQUIRED** |
| **LG-05** | Supabase Auth Migration Evidence | Verify non-inferential saga migration script against staging `auth.users` and audit logs without fabricating `last_completed_step` or `resume_state`. | **LIVE VERIFICATION REQUIRED** |

---

## 2. Residual Architectural Risks

1. **External Non-Idempotent Side Effects (`T376`):** If a future external integration lacks both an idempotency key and a deterministic reconciliation API, PostgreSQL lease fencing alone cannot provide end-to-end exactly-once execution; such calls must route to manual reconciliation on ambiguous crash.
2. **Clock Skew Between Edge Workers and PostgreSQL:** Lease acquisition, renewal, and completion CAS rely exclusively on PostgreSQL `pg_catalog.now()`, avoiding Edge Runtime clock drift for lease state, while webhook replay window (`-300s`/`+60s`) uses Edge Runtime UTC epoch seconds and depends on Deno platform NTP accuracy.
3. **Zero Live Execution:** All `384` tests (`T01`–`T384`) remain `SPECIFICATION-ONLY — NOT EXECUTED`.
