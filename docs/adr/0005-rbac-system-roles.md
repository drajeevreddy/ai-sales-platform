# ADR 0005 — RBAC: fixed system roles first, custom roles later

**Status:** Accepted · **Date:** 2026-11-17

## Context
The brief requires `roles` and `permissions` tables. Fully dynamic per-organisation permission sets are not needed for Phase 1 and would slow delivery of actual working controls.

## Decision
- Phase 1 ships **fixed system roles**: `OWNER`, `ADMIN`, `MEMBER`, `VIEWER` (enum on `organisation_members.role`) with a permission matrix maintained in `packages/config` (single source, unit-tested).
- Guards enforce permissions server-side via `@RequirePermissions(...)` decorators; the UI never gates alone.
- A `roles`/`permissions` table pair (custom roles per organisation) is scheduled with Phase 2 settings work; the permission strings used now are the same vocabulary the tables will store later, so no migration of concept is required.

## Consequences
- Less schema surface now, working enforcement now.
- Enabling custom roles later = persisting the matrix + per-org overrides; guard code unchanged.
