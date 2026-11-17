# TASKS.md

# AI Sales Automation Platform — Delivery Tracker

## How to use this tracker

- Work from top to bottom unless a dependency requires otherwise.
- Mark a task `[x]` only when implemented and verified.
- Use `[ ]` for not started and `[~]` for in progress.
- Record evidence (test name, PR, migration, or deployment) for completed high-risk tasks.
- Do not mark provider integrations complete until a real credential-backed test succeeds.
- Keep this file updated at the end of every Claude Code work session.

## Status summary

- [x] Phase 0 — Repository discovery and architecture baseline
- [~] Phase 1 — Foundation and tenancy (core complete; MFA, RLS CI check, CI pending)
- [ ] Phase 2 — SaaS dashboard and onboarding
- [ ] Phase 3 — Lead Generation Agent
- [ ] Phase 4 — Outreach Agent
- [ ] Phase 5 — Sales Calling Agent
- [ ] Phase 6 — CRM Integration Agent
- [ ] Phase 7 — Durable orchestration and approvals
- [ ] Phase 8 — Billing and analytics
- [ ] Phase 9 — Security, testing, and production release

---

## Phase 0 — Repository discovery and architecture baseline

- [x] Inspect existing repository, runtime versions, package managers, and current implementation.
- [x] Identify existing code that must be preserved. (Repo contained only planning docs.)
- [x] Create or update `ARCHITECTURE.md`.
- [x] Create or update `AGENTS.md`.
- [x] Create this `TASKS.md`.
- [x] Record major decisions as ADRs. (docs/adr/0001–0005)
- [x] Choose and document package manager and monorepo tooling. (pnpm 12 + workspaces, ADR-0001)
- [ ] Create initial risk register and dependency map.

**Exit criteria:** Repository state and architecture are documented; implementation plan is agreed; no existing functionality was overwritten without review.

## Phase 1 — Foundation and tenancy

### Monorepo and developer experience
- [x] Set up monorepo workspaces. (pnpm-workspace.yaml)
- [x] Configure TypeScript strict mode. (tsconfig.base.json + per-package configs)
- [ ] Configure Python environment and type/lint tooling. (Phase 3 entry)
- [x] Configure formatting and linting. (ESLint 9 flat config + Prettier)
- [x] Add environment variable validation. (Zod, apps/api/src/config/env.ts)
- [x] Add Docker Compose for local dependencies. (Postgres 16 + pgvector, Redis 7)
- [x] Add health and readiness endpoints. (/api/v1/health, /health/ready)

### Data and identity
- [x] Provision PostgreSQL and Redis locally.
- [x] Establish migration workflow. (Prisma migrations in packages/db; RLS SQL applied separately, ADR-0003)
- [x] Implement users and organisations.
- [x] Implement organisation membership and invitations.
- [x] Implement authentication and secure sessions. (Argon2id, JWT access + rotating refresh with reuse detection, ADR-0004)
- [x] Implement RBAC and server-side permission guards. (ADR-0005, permission matrix in packages/config)
- [x] Add organisation-scoped data access helpers. (withTenant() in @platform/db)
- [x] Implement PostgreSQL RLS where appropriate. (audit_logs; two-role model, ADR-0002)
- [x] Add cross-tenant isolation tests. (service-layer and direct RLS tests in tenancy.e2e-spec.ts)
- [x] Add audit event foundation. (audit_logs table + AuditService, org- and platform-scoped)
- [ ] Add CI pipeline running lint/typecheck/tests. (GitHub Actions — next session)
- [ ] Add a CI check that fails when a tenant table is missing from rls.sql.

**Exit criteria:** ✅ Met — a user can authenticate, create an organisation, invite members, and access only authorised organisation data (verified by 36 e2e tests).

## Phase 2 — SaaS dashboard and onboarding

### UI foundation
- [ ] Establish design tokens and component conventions.
- [ ] Build responsive application shell and navigation.
- [ ] Implement light/dark themes.
- [ ] Build reusable tables, forms, dialogs, cards, charts, and notifications.
- [ ] Add loading, empty, error, and success states.

### Business onboarding
- [ ] Business profile setup.
- [ ] Products and services configuration.
- [ ] ICP configuration.
- [ ] Location and territory settings.
- [ ] Lead qualification and scoring criteria.
- [ ] Sales goals and KPI settings.
- [ ] Working hours and team assignment.
- [ ] Approval policy configuration.
- [ ] Knowledge document upload and processing status.
- [ ] Integration setup screens.

### Dashboard
- [ ] Overview page connected to real API data.
- [ ] Agent status page.
- [ ] Activity feed.
- [ ] Pending approvals view.
- [ ] Integration health view.

**Exit criteria:** A tenant can complete onboarding and manage its business settings from a functional dashboard.

## Phase 3 — Lead Generation Agent

- [ ] Define versioned Pydantic input/output schemas.
- [ ] Define LeadProvider interface.
- [ ] Implement CSV import with validation and preview.
- [ ] Implement lead and company domain models.
- [ ] Implement normalisation and deduplication.
- [ ] Implement tenant-configurable ICP evaluation.
- [ ] Implement configurable lead scoring.
- [ ] Implement provenance and source timestamps.
- [ ] Add one authorised provider adapter.
- [ ] Add sandbox/mock provider.
- [ ] Build lead list, search, filters, details, and activity timeline.
- [ ] Add unit and integration tests.
- [ ] Add agent evaluation cases.

**Exit criteria:** A tenant can import leads, qualify and score them, inspect the source, and prepare eligible records for outreach.

## Phase 4 — Outreach Agent

- [ ] Define MessagingProvider, EmailProvider, and SmsProvider interfaces.
- [ ] Implement campaign and sequence domain models.
- [ ] Implement message template management.
- [ ] Implement channel-specific consent records.
- [ ] Implement suppression and unsubscribe handling.
- [ ] Implement campaign eligibility checks.
- [ ] Implement outbound idempotency.
- [ ] Implement email adapter.
- [ ] Implement WhatsApp Business adapter.
- [ ] Implement SMS adapter where configured and legally eligible.
- [ ] Implement inbound webhook verification and deduplication.
- [ ] Implement reply classification.
- [ ] Implement follow-up scheduling and limits.
- [ ] Build campaign management UI.
- [ ] Build unified conversation inbox.
- [ ] Add mock provider and sandbox mode.
- [ ] Add tests for opt-out, suppression, duplicate webhooks, and retries.

**Exit criteria:** A tenant can create a campaign, approve it, communicate through a configured channel, process replies, and stop communication immediately after opt-out.

## Phase 5 — Sales Calling Agent

- [ ] Define VoiceProvider interface.
- [ ] Define call request and outcome schemas.
- [ ] Implement voice agent configuration per tenant.
- [ ] Implement AI identity disclosure.
- [ ] Implement calling eligibility and consent checks.
- [ ] Implement approved qualification scripts.
- [ ] Implement voice provider adapter.
- [ ] Implement sandbox call simulation.
- [ ] Implement call status webhooks with signature verification.
- [ ] Implement structured call summaries.
- [ ] Implement qualification result extraction.
- [ ] Implement human handoff.
- [ ] Implement Google Calendar adapter.
- [ ] Implement Microsoft Outlook adapter.
- [ ] Implement availability checking and confirmed booking.
- [ ] Implement meeting confirmation notifications.
- [ ] Add retention and access controls for recordings/transcripts.
- [ ] Add call outcome and booking tests.

**Exit criteria:** The calling agent can complete a sandbox conversation, produce a validated summary, hand off to a human, and book a meeting through a configured calendar after user confirmation.

## Phase 6 — CRM Integration Agent

- [ ] Define CRMProvider interface.
- [ ] Implement external record mapping.
- [ ] Implement sync job lifecycle and status tracking.
- [ ] Implement idempotent contact/company upsert.
- [ ] Implement deal and activity synchronisation.
- [ ] Implement task and note synchronisation.
- [ ] Implement conflict detection and resolution policy.
- [ ] Implement retry and rate-limit handling.
- [ ] Implement manual resync.
- [ ] Implement HubSpot adapter.
- [ ] Implement Salesforce adapter.
- [ ] Implement Pipedrive adapter.
- [ ] Build CRM connection and sync status UI.
- [ ] Add sandbox adapter and fixtures.
- [ ] Add integration tests for duplicate and conflicting updates.

**Exit criteria:** At least one credential-backed CRM integration successfully syncs records, and all adapters have tested sandbox behaviour.

## Phase 7 — Durable orchestration and approvals

- [ ] Deploy Temporal locally and configure workers.
- [ ] Define workflow event and command contracts.
- [ ] Implement workflow start, status, pause, resume, and cancel.
- [ ] Integrate LangGraph as bounded agent execution activities.
- [ ] Implement lead-to-outreach workflow.
- [ ] Implement response-to-calling workflow.
- [ ] Implement meeting-to-CRM workflow.
- [ ] Implement approval policy evaluation.
- [ ] Implement approval inbox and decision audit trail.
- [ ] Implement workflow timers and follow-up scheduling.
- [ ] Implement retry policies for transient errors.
- [ ] Implement idempotent side-effect activities.
- [ ] Implement failure recovery and operator visibility.
- [ ] Build workflow execution timeline.
- [ ] Build workflow visualisation.
- [ ] Test pause/resume, rejection, expiry, cancellation, retries, and worker restarts.

**Exit criteria:** The complete four-agent funnel runs in sandbox mode through durable workflows and can pause for approval and resume safely.

## Phase 8 — Billing and analytics

### Billing
- [ ] Define plan and entitlement model.
- [ ] Implement usage metering.
- [ ] Implement backend plan enforcement.
- [ ] Implement Razorpay adapter.
- [ ] Verify payment webhooks.
- [ ] Implement subscription lifecycle.
- [ ] Build billing and usage screens.
- [ ] Test plan limit enforcement and payment event idempotency.

### Analytics
- [ ] Define event sources and metric definitions.
- [ ] Implement lead funnel metrics.
- [ ] Implement outreach metrics.
- [ ] Implement calling metrics.
- [ ] Implement meeting and CRM metrics.
- [ ] Implement agent and workflow reliability metrics.
- [ ] Implement provider and model usage/cost tracking.
- [ ] Build date, campaign, channel, source, and team filters.
- [ ] Label estimates and projections distinctly from actuals.
- [ ] Test calculations against known fixtures.

**Exit criteria:** Usage and subscription limits are enforced server-side; dashboard metrics reconcile to persisted source records.

## Phase 9 — Security, testing, and production release

### Security and privacy
- [ ] Complete threat model.
- [ ] Review tenant isolation and RLS policies.
- [ ] Review RBAC and privileged operations.
- [ ] Review secret storage and rotation.
- [ ] Review webhook security.
- [ ] Review prompt injection and tool permissions.
- [ ] Review consent, opt-out, suppression, and channel eligibility.
- [ ] Review data retention, export, and deletion.
- [ ] Obtain legal review for target-market communication and privacy obligations.

### Quality and operations
- [ ] Complete unit test suite.
- [ ] Complete integration test suite.
- [ ] Complete end-to-end critical paths.
- [ ] Complete AI evaluation suite.
- [ ] Run load and failure-recovery tests.
- [ ] Configure structured logs and trace correlation.
- [ ] Configure metrics, dashboards, and alerts.
- [ ] Configure backups and restore test.
- [ ] Configure CI/CD.
- [ ] Document deployment and rollback.
- [ ] Document provider credential setup.
- [ ] Complete production readiness review.

**Exit criteria:** Critical acceptance tests pass, security controls are verified, operational runbooks exist, and a release candidate is deployed to a staging environment.

---

## Cross-phase release checklist

- [ ] No secrets committed to source control.
- [ ] No tenant can access another tenant's records.
- [ ] All outbound actions re-check consent and suppression.
- [ ] All consequential actions have audit records.
- [ ] Side-effecting operations are idempotent.
- [ ] All integrations report truthful connection status.
- [ ] Demo data is clearly labelled.
- [ ] No fake production analytics.
- [ ] No dead buttons or unfinished controls represented as complete.
- [ ] Documentation matches actual implementation.

## Current session log

Add a dated entry after each engineering session:

### Session template
- Date:
- Phase:
- Completed:
- Tests/checks:
- Known issues:
- External credentials/setup pending:
- Next tasks:

---

### 2026-11-17 — Session 1
- Phase: 0 + 1 (Foundation and tenancy)
- Completed:
  - Monorepo (pnpm workspaces): `apps/api` (NestJS 11), `packages/db` (Prisma 6), `packages/config`, `packages/shared-types`.
  - Docker Compose for PostgreSQL 16 (pgvector image) + Redis 7; init scripts create `ai_sales_platform`, `ai_sales_test`, and the `app_owner`/`app_user` roles (ADR-0002).
  - Prisma schema Phase 1 tables (users, organisations, organisation_members, invitations, sessions, audit_logs) mapped to snake_case; initial migration applied to dev + test DBs.
  - PostgreSQL RLS on tenant tables via `packages/db/prisma/sql/rls.sql` with `NULLIF` fail-closed GUC handling; `withTenant()` transaction-scoped helper.
  - Auth: register/login/logout/refresh/me; Argon2id hashing; JWT access tokens; generation-based refresh rotation with reuse detection (revokes all user sessions); httpOnly cookies (access cookie `/`, refresh cookie path-scoped to `/api/v1/auth`) plus Bearer support.
  - Tenancy: server-side membership validation on every request (`X-Organisation-Id` is never trusted); organisation CRUD-lite, members list/role-change/remove (with last-owner protection), invitations (create/list/revoke/accept with token hashing, email-match enforcement); member removal revokes sessions.
  - RBAC: OWNER/ADMIN/MEMBER/VIEWER permission matrix in `@platform/config`, enforced by guards + `@RequirePermissions` (ADR-0005).
  - Audit foundation: platform- and org-scoped audit writes; paginated audit history endpoint.
  - OpenAPI docs at /docs; health/readiness endpoints; global validation pipe; standard error envelope; rate limiting (auth endpoints tightened).
  - ESLint flat config + Prettier; Zod env validation; live smoke test of built server passed.
- Tests/checks:
  - 7 unit tests (RBAC matrix) — pass.
  - 36 e2e tests against real `ai_sales_test` DB (auth flows, refresh rotation + reuse detection, cross-tenant service isolation, direct RLS read/write isolation, invitation lifecycle, RBAC, audit visibility, pagination) — all pass.
  - `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test:e2e` — all pass.
  - Live smoke: boot built server, health/ready, register, login, org-scoped audit read, Swagger.
- Known issues:
  - Supertest cookie-header handling required helper `cookieHeader()`; `sessionRequest` removed (supertest 7 chainability).
  - Prisma generated client resolves via packages/db; apps must not import `@prisma/client` directly (enforced by convention, noted in docs).
  - Dev and test DBs share a Postgres container; CI should run tests against a disposable instance.
- External credentials/setup pending:
  - None yet for Phase 1. Email delivery of invitations requires an email provider (Phase 4 adapter); MFA deferred to Phase 9 security work.
- Next tasks (from TASKS.md):
  - Add GitHub Actions CI (lint, typecheck, unit + e2e against disposable Postgres).
  - Add CI check that every tenant table appears in `rls.sql`.
  - Create initial risk register and dependency map (Phase 0 leftover).
  - Begin Phase 2: design tokens, app shell, onboarding wizard, organisation settings UI.

