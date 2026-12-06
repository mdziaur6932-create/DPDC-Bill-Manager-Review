# DPDC Bill Manager — v4.7 Remaining Risks & Live Gates

**Document Version:** `4.7` (**SPECIFICATION-ONLY — NOT EXECUTED**; Phase B1 NOT Approved)  
**Parent Baseline:** `v4.6` (`04513236281b6c0bbaf483732df56b5a6980ef69`)

---

## 1. Open Pre-Implementation Live Verification Gates

Because `v4.7` is strictly documentation-only, all runtime behaviors remain **NOT VERIFIED LIVE** and must be verified in staging before any production rollout or Phase B1 approval:

| Gate ID | Area | Required Live Verification | Current Status |
|---|---|---|---|
| **LG-01** | PostgreSQL Index Predicate & `pg_catalog` | Execute `pg_get_expr(indpred, indrelid)` and `pg_catalog.pg_index` / `pg_attribute` verification against target PostgreSQL (`15`/`16`/`17`). | **LIVE VERIFICATION REQUIRED** |
| **LG-02** | `LEAST(...)`, `clock_timestamp()`, 8-Condition CAS & Row Locking | Execute `T385`–`T402` against live PostgreSQL transactions (`READ COMMITTED` and `REPEATABLE READ`/`SERIALIZABLE`) to verify `LEAST(...)` syntax, `clock_timestamp()` single-capture behavior, 8-Condition Completion CAS, row-lock serialization, and TX B rollback. | **LIVE VERIFICATION REQUIRED** |
| **LG-03** | Deno Edge Runtime WebCrypto | Verify `crypto.subtle` HMAC verification, raw `Uint8Array` body handling, strict decoding, `-300s`/`+60s` timestamp skew, and `PREVIOUS_SECRET_EXPIRES_AT` on target Supabase Edge Runtime (`T381`–`T384`). | **LIVE VERIFICATION REQUIRED** |
| **LG-04** | Email Provider Webhook & Idempotency | Confirm provider signature format, timestamp header, and idempotency/reconciliation endpoints (`T375`–`T376`). | **LIVE VERIFICATION REQUIRED** |
| **LG-05** | Supabase Auth Migration Evidence | Verify non-inferential saga migration against staging `auth.users` and audit logs. | **LIVE VERIFICATION REQUIRED** |

---

## 2. Residual Risks

1. **External Non-Idempotent Side Effects (`T376`):** PostgreSQL row locking and the 8-Condition Completion CAS protect database state only; non-idempotent external API calls without reconciliation must still route to manual recovery on ambiguous crash.
2. **PostgreSQL vs. Edge Worker Clock:** All lease timestamps and comparisons run inside PostgreSQL using `pg_catalog.clock_timestamp()`, isolating lease correctness from Edge Worker clock drift. Webhook replay windows (`-300s`/`+60s`) remain dependent on Deno Edge Runtime UTC NTP accuracy.
3. **Zero Live Execution:** All `402` tests (`T01`–`T402`) remain `SPECIFICATION-ONLY — NOT EXECUTED`.
