# Security controls

Implemented and verified by the test suite (`apps/api/test/*`), unless noted otherwise.

## Authentication & sessions (ADR-0004)
- Argon2id password hashing (memoryCost 19456, timeCost 2).
- JWT access tokens (15 min) + generation-based refresh tokens (30 days, SHA-256 hashed at rest).
- **Refresh reuse detection**: presenting an already-rotated token revokes ALL sessions of that user + audit event.
- httpOnly cookies (`SameSite=Lax`); refresh cookie path-scoped to `/api/v1/auth`; Bearer supported for non-browser clients.
- Logout and member removal revoke sessions immediately.
- **TOTP two-factor authentication** (RFC 6238, ±1 step): secret encrypted with AES-256-GCM, 8 single-use
  recovery codes (SHA-256 hashed). Login returns a short-lived, single-use challenge token signed with a
  key derived from (never equal to) the access-token secret; no session cookies are issued until the
  second factor succeeds. Enrolling/disabling requires a valid current code; both are audited.
- **Password reset**: 32-byte token, SHA-256 hashed at rest, 30-minute TTL, single use; all sessions are
  revoked on success. Responses never reveal whether an email exists. Without an email provider the token
  is returned as an explicitly labelled sandbox value in non-production only.
- **Password change**: requires the current password, revokes every other session, keeps the current one.

## Tenancy (ADR-0002)
- Membership validated server-side on every request; the `X-Organisation-Id` header is never trusted alone.
- Two DB roles: `app_owner` (migrations/platform ops) and `app_user` (RLS-enforced runtime).
- PostgreSQL RLS on all 39 tenant tables; child tables protected through parents + cascading FKs.
- Fail-closed: unset org context ⇒ zero rows; cross-org writes rejected.
- `scripts/verify-rls.sh` (CI) fails if any tenant table lacks RLS + policy.

## RBAC (ADR-0005)
- OWNER/ADMIN/MEMBER/VIEWER matrix in `@platform/config`; enforced by guards with
  `@RequirePermissions`. Unit-tested + e2e-tested (e.g. MEMBER cannot invite, ADMIN cannot demote OWNER).
- **Custom roles** per organisation: an explicit permission set that replaces the system matrix for the
  assigned member. Permissions are validated against the catalog, membership lookup is org-scoped, the
  OWNER role cannot be replaced, and a role cannot be deleted while members still use it.
  Enforced in `OrganisationGuard`/`PermissionsGuard` from the membership row, not from the client.

## Data protection
- Integration secrets encrypted at rest with AES-256-GCM (`CREDENTIAL_ENCRYPTION_KEY` → scrypt-derived key);
  secrets are never returned by any endpoint (tested).
- Passwords/emails never logged; transcripts are stored per retention policy (recording storage pending S3 setup).
- **Data export**: `GET /api/v1/organisations/current/export` returns a JSON archive of all tenant data
  (business config, leads, conversations, calls, CRM, workflows, approvals, audit logs, notifications,
  integration metadata). Encrypted credential payloads are excluded by construction (tested).
- **Deletion**: OWNER schedules organisation deletion by typing the slug; a 14-day grace period follows
  during which all tenant actions are blocked except export/cancel. `pnpm --filter @platform/db
  purge:deleted-orgs` (systemd timer in the AWS kit) hard-deletes due organisations. User account
  erasure anonymises the profile, revokes sessions, and requires ownership transfer first.
  Both are audited.

## Webhooks
- Idempotent by `(organisation_id, source, external_id)` unique key — duplicate deliveries are ignored.
- Razorpay webhook verifies HMAC-SHA256 (timing-safe) and fails closed when unconfigured.
- OmniDimension webhook is a per-call URL containing a random token compared in constant time; the call
  is resolved from the token, never from the payload.
- Sandbox reply route is org-scoped and rate-limited; real provider webhooks will use
  credential-derived org mapping + signature verification when credentials exist.

## Input handling
- Zod-validated environment at boot; class-validator whitelisting (`forbidNonWhitelisted`) on all DTOs.
- Inbound message content treated as untrusted; classification logic ignores embedded instructions (tested,
  including prompt-injection eval cases).
- Rate limiting: 300 req/min/IP global, 20/min auth, 600/min webhooks.

## Observability
- Every request carries `x-request-id` (inbound honoured, otherwise generated) and a structured JSON
  access log with method/path/status/duration/user/org. Error responses echo `requestId` for support.
- `GET /api/v1/metrics` exposes Prometheus counters + request-latency histograms. Token-gated by
  `METRICS_TOKEN`; returns 404 in production when no token is configured.
- Real-time UI updates use Server-Sent Events (`GET /api/v1/events/stream`) authenticated by cookie and
  membership-verified per organisation. Events are invalidation hints only — REST is authoritative.

## Compliance posture (India)
- Channel-specific consent records (channel, status, source, purpose, granted/withdrawn timestamps).
- Suppression by email/phone with reasons; opt-outs are immediate and unconditional.
- Outreach blocks when consent is uncertain (tested: funnel ends gracefully with a notification).
- Data access/export and erasure workflows exist (above). TRAI/DLT registration, WhatsApp policy review,
  DPDP legal review, DPA templates, and a penetration test remain **manual pending tasks** (TASKS.md).
