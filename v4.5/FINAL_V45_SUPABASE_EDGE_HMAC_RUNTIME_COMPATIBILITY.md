# DPDC Bill Manager 2.0 — v4.5 Supabase Edge Runtime HMAC Compatibility

**Document Version:** `4.5` (Documentation-Only Specification — Phase B1 NOT Approved)

---

## 1. Deno Runtime vs Node.js `crypto.timingSafeEqual`

Supabase Edge Functions execute on the **Deno** runtime, **not** Node.js. `v4.4` referenced Node.js `crypto.timingSafeEqual`. In Deno, constant-time HMAC verification uses the Web Standard **`crypto.subtle.verify()`** API directly (no Node.js globals required).

---

## 2. Web Crypto Verification Contract (`--no-verify-jwt` Gateway)

1. **Raw Body Capture:** Read exact request bytes via `new Uint8Array(await req.arrayBuffer())` **before** any JSON parsing.
2. **Bidirectional Timestamp Window:** Reject if `now - ts > 300s` (past age) or `ts - now > 60s` (future clock skew).
3. **Byte Encoding & Signature Decoding:**
   - Secret encoded via `new TextEncoder().encode(secret)`.
   - `crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["verify"])`.
   - Decode incoming hex/base64 signature strictly into `Uint8Array`; malformed encoding returns **`401 Unauthorized`** immediately.
4. **Constant-Time Verification:** `await crypto.subtle.verify("HMAC", key, signatureBytes, rawBodyBytes)`.
5. **Bounded Secret Rotation:** Check `ACTIVE_WEBHOOK_SECRET`; if `PREVIOUS_WEBHOOK_SECRET` is configured and `now <= PREVIOUS_SECRET_EXPIRES_AT`, try it; reject expired previous secrets.
6. **Provider-Specific Details (`LIVE VERIFICATION REQUIRED`):** Exact header names, timestamp format, and signing string format (e.g., `svix-id.svix-timestamp.rawBody` vs raw body alone) depend on the chosen email provider and must be verified live in Phase B1.
