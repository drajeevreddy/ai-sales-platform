# ADR 0003 — Prisma migrations live in packages/db; database/ holds seeds and raw SQL

**Status:** Accepted · **Date:** 2026-11-17

## Context
The project brief proposes `database/migrations`, `database/seeds`, `database/schema`. Prisma (our chosen ORM for the TypeScript backend) keeps schema and migrations together in one directory to run `prisma migrate dev/deploy` reliably.

## Decision
- Prisma schema + generated migrations live in `packages/db/prisma/` (single source of truth for the relational schema).
- `database/seeds/` holds seed scripts (SQL/TS) for demo and baseline data.
- Raw SQL that Prisma migrations cannot express cleanly (e.g. RLS policies, pgvector indexes) is applied by `pnpm --filter @platform/db rls:apply` from `packages/db/prisma/sql/`.

## Consequences
- One migration workflow (`pnpm db:migrate`); no dual migration systems.
- `docs/database.md` documents this mapping so contributors are not confused by the brief's directory sketch.
