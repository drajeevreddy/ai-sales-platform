# ADR 0004 — Sessions: JWT access tokens + rotating refresh tokens in PostgreSQL

**Status:** Accepted · **Date:** 2026-11-17

## Context
We need secure authentication for a multi-tenant SaaS with organisation switching, revocation (team member removal, logout, compromise), and future MFA support.

## Decision
- **Access token:** JWT (15 min default), `sub` = user id, `sid` = session id. Delivered in an `HttpOnly; SameSite=Lax; Secure` cookie scoped to `/api/v1/auth`… and also accepted as `Authorization: Bearer` for API clients.
- **Refresh token:** opaque 64-byte random token, SHA-256 hashed at rest in `sessions`. Rotated on every use. 30-day absolute expiry.
- **Reuse detection:** presenting an already-rotated refresh token revokes **all** sessions of that user (compromise response) and raises an audit event.
- **Organisation context:** never embedded in the token. Sent per-request via `X-Organisation-Id`; validated against `organisation_members` on every request (cheap indexed lookup; Redis-cacheable later). This guarantees the client can never assert membership the server has not verified.

## Consequences
- Stateful sessions: logout/member removal takes effect immediately for refresh; access tokens expire within ≤15 min. We accept this window; a `sessionVersion` claim can shorten it if needed later.
- JWT secrets are env-configured and never committed.
