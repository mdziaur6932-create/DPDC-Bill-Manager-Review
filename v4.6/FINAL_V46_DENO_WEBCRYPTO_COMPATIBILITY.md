# DPDC Bill Manager 2.0 — v4.6 Deno Web Crypto Compatibility

**Document Version:** `4.6` (Documentation-Only Audit — **Live Edge Runtime NOT Executed**; Phase B1 NOT Approved)

---

## Verification of v4.5 `crypto.subtle.verify()` Contract

1. **Raw Body Capture:** `new Uint8Array(await req.arrayBuffer())` before any JSON parsing.
2. **Strict Signature Decoding:** Malformed hex/base64 returns `401 Unauthorized` immediately.
3. **Bidirectional Timestamp Check:** Rejects past age `> 300s` and future clock skew `> 60s`.
4. **Bounded Secret Rotation:** `PREVIOUS_WEBHOOK_SECRET` rejected once `now > PREVIOUS_SECRET_EXPIRES_AT`.
5. **Unverified Until Provider Selected & Tested (`LIVE VERIFICATION REQUIRED`):** Exact provider header names, signing-string format, and live Supabase Edge Runtime execution remain **NOT PERFORMED**.
