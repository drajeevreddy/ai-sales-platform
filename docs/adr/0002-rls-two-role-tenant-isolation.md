# ADR 0002 — Two-database-role model for tenant isolation (RLS)

**Status:** Accepted · **Date:** 2026-11-17

## Context
Tenant-owned data must be isolated at the database layer as defence in depth (AGENTS.md, ARCHITECTURE.md §10). PostgreSQL Row-Level Security requires a way to scope queries to an organisation. A single connection role with a "bypass" GUC weakens the guarantee: any code path that sets the bypass flag silently disables isolation.

## Decision
Two database roles:

| Role | Purpose | RLS behaviour |
|---|---|---|
| `app_owner` | Migrations, platform-level operations (auth lookup, membership, invitations, org creation) | Table owner — RLS not applied to owner by default; tenant tables are created with `FORCE ROW LEVEL SECURITY` only affecting non-owner roles |
| `app_user` | Tenant-scoped runtime queries | `FORCE ROW LEVEL SECURITY` enforced; policies read `current_setting('app.current_organization_id')` |

- The NestJS API holds **two Prisma clients**: the platform client (`DATABASE_URL`, `app_owner`) and the tenant client (`DATABASE_TENANT_URL`, `app_user`).
- Tenant-scoped services run queries through `withTenant(organisationId, fn)`, which opens a transaction, runs `set_config('app.current_organization_id', $1, true)` (transaction-local), and executes all queries inside it.
- A tenant query executed **without** a tenant context returns zero rows (or errors) rather than leaking data.
- `users` (global identity) and `organisation_members` are accessed via the platform client and guarded at the service layer; membership is always re-verified server-side from the authenticated session — the client-supplied organisation header is never trusted as authorisation.

## Consequences
- Two connection pools (small overhead, acceptable).
- New tenant tables must be registered in `rls.sql` (enable RLS + grant to `app_user`). CI must fail if a tenant-scoped table is missing from that file (tracked in TASKS).
- `FORCE ROW LEVEL SECURITY` on tenant tables means even table-owning code paths through `app_user` cannot bypass; `app_owner` is only used by audited platform service code.
