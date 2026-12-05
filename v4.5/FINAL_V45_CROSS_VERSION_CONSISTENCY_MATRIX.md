# DPDC Bill Manager 2.0 — v4.5 Cross-Version Consistency Matrix (`v2.2`–`v4.5`)

**Document Version:** `4.5` (Documentation-Only Audit — Phase B1 NOT Approved)

---

| Topic | Superseded Rule (`v4.4`) | Authoritative `v4.5` Rule |
| :--- | :--- | :--- |
| **Webhook Lease Fencing & Renewal** | `v4.4` checked `lease_owner_worker_id` without `lease_token`, `lease_generation`, or `max_processing_deadline`. | Per-acquisition `lease_token` + monotonic `lease_generation` + `lease_expires_at > now()` + `max_processing_deadline` (5 min cap). |
| **Exactly-Once vs External Effects** | `v4.4` needed strict separation of DB vs external guarantees. | DB-only effects in TX B = **exactly-once within 1 PostgreSQL TX**; external HTTP = **at-least-once / effectively-once** via outbox/inbox idempotency keys. |
| **Edge Runtime HMAC Verification** | `v4.4` referenced Node.js `crypto.timingSafeEqual`. | Deno Web Standard `crypto.subtle.verify("HMAC", ...)` on raw `Uint8Array` bytes (`new Uint8Array(await req.arrayBuffer())`). |
| **PostgreSQL Expr Normalization** | `v4.4` used `btrim(..., '()')`. | Structural `pg_catalog` checks (`indnkeyatts = 1`, `indnatts = 1`) + balanced-outer-paren stripping (depth check). |
