# DPDC Bill Manager 2.0 — v4.4 HMAC Timestamp & Replay Security

**Document Version:** `4.4` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Bidirectional Timestamp Window & Raw-Body Verification

1. **Maximum Past Age:** Reject if `server_now_sec - webhook_ts_sec > 300` (5 minutes).
2. **Maximum Future Clock Skew:** Reject if `webhook_ts_sec - server_now_sec > 60` (1 minute).
3. **Raw Request Body & Constant-Time Comparison (`v4.5` Deno Web Crypto Updated):** Verify provider HMAC signature over the **exact raw UTF-8 request bytes** using Deno Web Standard `crypto.subtle.verify("HMAC", ...)` (`v4.5/FINAL_V45_SUPABASE_EDGE_HMAC_RUNTIME_COMPATIBILITY.md`, superseding Node.js `crypto.timingSafeEqual`).
4. **Secret Rotation With Hard Expiry:** Support `ACTIVE_WEBHOOK_SECRET` + `PREVIOUS_WEBHOOK_SECRET` (identified by secret ID if supported), **strictly bounded by `PREVIOUS_SECRET_EXPIRES_AT`** (e.g., 24h) — expired previous secrets are **rejected** and never accepted indefinitely.
5. **Pre-Auth Untrusted Payload Rule:** Never trust `saga_id`, `generation`, or recipient email before HMAC + timestamp verification succeeds.
6. **Provider-Specific Details (`LIVE VERIFICATION REQUIRED`):** Exact header names (`svix-signature` / `x-resend-signature` / `x-postmark-signature`) and timestamp encoding depend on the chosen provider and require live Phase B1 verification.
7. **Clock Sync & Monitoring:** Assumes NTP-synchronized Edge Function runtime; emit alert metrics on excessive clock-skew or invalid-signature rejections.
