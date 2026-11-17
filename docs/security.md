# Security controls

Implemented and verified by the test suite (`apps/api/test/*`), unless noted otherwise.

## Authentication & sessions (ADR-0004)
- Argon2id password hashing (memoryCost 19456, timeCost 2).
- JWT access tokens (15 min) + generation-based refresh tokens (30 days, SHA-256 hashed at rest).
- **Refresh reuse detection**: presenting an already-rotated token revokes ALL sessions of that user + audit event.
- httpOnly cookies (`SameSite=Lax`); refresh cookie path-scoped to `/api/v1/auth`; Bearer supported for non-browser clients.
- Logout and member removal revoke sessions immediately.

## Tenancy (ADR-0002)
- Membership validated server-side on every request; the `X-Organisation-Id` header is never trusted alone.
- Two DB roles: `app_owner` (migrations/platform ops) and `app_user` (RLS-enforced runtime).
- PostgreSQL RLS on all 38 tenant tables; child tables protected through parents + cascading FKs.
- Fail-closed: unset org context ⇒ zero rows; cross-org writes rejected.
- `scripts/verify-rls.sh` (CI) fails if any tenant table lacks RLS + policy.

## RBAC (ADR-0005)
- OWNER/ADMIN/MEMBER/VIEWER matrix in `@platform/config`; enforced by guards with
  `@RequirePermissions`. Unit-tested + e2e-tested (e.g. MEMBER cannot invite, ADMIN cannot demote OWNER).

## Data protection
- Integration secrets encrypted at rest with AES-256-GCM (`CREDENTIAL_ENCRYPTION_KEY` → scrypt-derived key);
  secrets are never returned by any endpoint (tested).
- Passwords/emails never logged; transcripts are stored per retention policy (recording storage pending S3 setup).

## Webhooks
- Idempotent by `(source, external_id)` unique key — duplicate deliveries are ignored.
- Razorpay webhook verifies HMAC-SHA256 (timing-safe) and fails closed when unconfigured.
- Sandbox reply route is org-scoped and rate-limited; real provider webhooks will use
  credential-derived org mapping + signature verification when credentials exist.

## Input handling
- Zod-validated environment at boot; class-validator whitelisting (`forbidNonWhitelisted`) on all DTOs.
- Inbound message content treated as untrusted; classification logic ignores embedded instructions (tested).
- Rate limiting: 300 req/min/IP global, 20/min auth, 600/min webhooks.

## Compliance posture (India)
- Channel-specific consent records (channel, status, source, purpose, granted/withdrawn timestamps).
- Suppression by email/phone with reasons; opt-outs are immediate and unconditional.
- Outreach blocks when consent is uncertain (tested: funnel ends gracefully with a notification).
- TRAI/DLT registration, WhatsApp policy review, and DPDP legal review remain **manual pending tasks** (TASKS.md).
