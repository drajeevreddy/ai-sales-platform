# AI Sales Automation Platform

A production-grade, multi-tenant AI Sales Automation SaaS platform. Four specialised agents
(Lead Generation, Outreach, Sales Calling, CRM Integration) are coordinated through durable
workflows with configurable human approval controls.

**Status:** Phase 1 (Foundation & Tenancy) complete and verified. See `TASKS.md` for the
live delivery tracker and `ARCHITECTURE.md` for the system design.

## Repository layout

```
apps/
  api/            NestJS REST API (/api/v1, OpenAPI docs at /docs)
  web/            Next.js dashboard        (Phase 2)
  agent-service/  FastAPI + LangGraph      (Phase 3+)
  workflow-worker/ Temporal workers        (Phase 7)
packages/
  db/             Prisma schema, migrations, RLS policies (@platform/db)
  config/         RBAC permission matrix and shared config (@platform/config)
  shared-types/   Typed API contracts (@platform/shared-types)
  ui/             Shared UI components     (Phase 2)
database/seeds/   Seed scripts (demo data is always clearly labelled)
infrastructure/   Docker init scripts, Terraform, monitoring (per phase)
docs/adr/         Architecture decision records
```

## Quick start (local development)

Prerequisites: Node 22+, pnpm 12, Docker with Compose.

```bash
cp .env.example .env            # then fill in real secrets (never commit .env)
pnpm install
pnpm db:up                      # PostgreSQL 16 (pgvector) + Redis 7 on localhost
pnpm db:migrate                 # Prisma migrations (interactive, dev DB)
pnpm db:rls                     # apply Row-Level Security policies + grants
pnpm db:seed:demo               # optional: seeded demo identity + DEMO DATA org
pnpm --filter @platform/api start:dev
pnpm --filter web dev           # dashboard on http://localhost:3000 (proxies the API)
# optional Python agent service:
cd apps/agent-service && uv run uvicorn agent_service.main:app --port 8100
# API: http://localhost:4000/api/v1  Swagger: http://localhost:4000/docs
```

## Demo account

`pnpm db:seed:demo` creates a fully-configured demo organisation (clearly labelled
DEMO DATA — leads, consent records, sandbox calls, a booked meeting, deals, a pending
campaign approval, and a completed funnel execution):

- **Login page:** use the "Use the demo account" button, or
- **Credentials:** `demo@aisales.test` / `Demo!Passphrase42`

Re-running the seed resets the demo organisation to its initial state.

## Testing

```bash
pnpm test:unit                  # RBAC matrix and pure logic tests
pnpm test:e2e                   # boots the API against the ai_sales_test DB:
                                # migrations + RLS are applied first automatically
pnpm typecheck                  # strict TS across the monorepo
pnpm lint                       # ESLint (flat config)
```

The e2e suite covers authentication, refresh-token rotation with reuse detection,
cross-tenant isolation (service layer **and** PostgreSQL RLS), invitation lifecycle,
and server-side RBAC enforcement.

## Environment

All configuration is validated at boot with Zod (see `apps/api/src/config/env.ts`).
Required variables are documented in `.env.example`. Never commit real secrets.

## Database roles (important)

Two PostgreSQL roles enforce tenant isolation (ADR-0002):

- `app_owner` — migrations and platform-level operations only.
- `app_user` — tenant runtime; PostgreSQL RLS scopes every query to the
  organisation set via `set_config('app.current_organization_id', ...)` inside
  `withTenant(...)` from `@platform/db`.

## Delivery phases

Phases 0–9 are tracked in `TASKS.md`. Provider integrations (WhatsApp, voice, CRM,
payments) are implemented as replaceable adapters per `ARCHITECTURE.md` §11 and are
only marked working after credential-backed tests succeed.
