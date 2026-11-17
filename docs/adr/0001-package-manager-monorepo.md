# ADR 0001 — Package manager and monorepo tooling

**Status:** Accepted · **Date:** 2026-11-17

## Context
The platform has four deployable units (web, api, agent-service, workflow-worker) plus shared packages. We need a dependency manager and workspace tooling that keeps installs reproducible and builds fast, without adding infrastructure we do not need yet.

## Decision
- **pnpm** (v12, Node 22) with `pnpm-workspace.yaml` workspaces.
- **No Turborepo / Nx yet.** Plain `pnpm -r` recursive scripts are sufficient at this scale. Revisit when the build graph grows past ~10 packages or CI times regress.
- TypeScript strict mode via a root `tsconfig.base.json`; each package extends it.

## Consequences
- Single lockfile (`pnpm-lock.yaml`), strict package boundaries via pnpm's default isolated `node_modules`.
- If build orchestration overhead becomes real, adopt Turborepo behind the same script names (`build`, `typecheck`, `lint`, `test`) with no call-site changes.
