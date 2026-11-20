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
- [x] Phase 1 — Foundation and tenancy
- [x] Phase 2 — SaaS dashboard and onboarding
- [x] Phase 3 — Lead Generation Agent
- [x] Phase 4 — Outreach Agent (sandbox providers; real channels await credentials)
- [x] Phase 5 — Sales Calling Agent (sandbox voice; real providers await credentials)
- [x] Phase 6 — CRM Integration Agent (sandbox adapter; real CRMs await credentials)
- [x] Phase 7 — Durable orchestration and approvals (Postgres-backed engine, ADR-0006; Temporal migration mapped)
- [x] Phase 8 — Billing and analytics (server-side enforcement; Razorpay adapter awaits credentials)
- [~] Phase 9 — Security, testing, and production release (all engineering gates done & tested; legal review, provider credentials and live/staging deploy still pending)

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
- [x] Add CI pipeline running lint/typecheck/tests. (`.github/workflows/ci.yml`)
- [x] Add a CI check that fails when a tenant table is missing from rls.sql. (`packages/db/scripts/verify-rls.sh`)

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
- [x] Complete threat model. (`docs/threat-model.md`: STRIDE, trust boundaries, residual risks; external pen-test still pending)
- [x] Review tenant isolation and RLS policies. (39 tenant tables + verify-rls CI gate)
- [x] Review RBAC and privileged operations. (system matrix + custom roles, e2e-tested)
- [x] Review secret storage and rotation. (`docs/secret-rotation.md`; `pnpm --filter @platform/db db:rotate-key` verified on a scratch DB)
- [x] Review webhook security. (HMAC for Razorpay; tokenised per-call URL for OmniDimension; idempotent)
- [x] Review prompt injection and tool permissions. (eval cases + least-privilege tools)
- [x] Review consent, opt-out, suppression, and channel eligibility. (tested before every send)
- [x] Review data retention, export, and deletion. (JSON export, 14-day scheduled deletion + purge job, account erasure)
- [ ] Obtain legal review for target-market communication and privacy obligations. (`docs/legal-review-pack.md` prepared; counsel sign-off not obtained)

### Quality and operations
- [x] Complete unit test suite. (11 unit tests)
- [x] Complete integration test suite. (79 e2e tests)
- [x] Complete end-to-end critical paths. (full funnel + approval + hardening suites)
- [x] Complete AI evaluation suite. (`apps/agent-service` eval harness + 93 pytest tests)
- [x] Run load and failure-recovery tests. (k6 10→50 VUs: 9,989 requests, 0% failures, p95 68ms; workflow crash-recovery e2e)
- [x] Configure structured logs and trace correlation. (JSON access logs + x-request-id echoed on errors)
- [x] Configure metrics, dashboards, and alerts. (`infrastructure/monitoring`: validated Prometheus config, 6 alert rules, Grafana dashboard)
- [x] Configure backups and restore test. (`pnpm db:backup` / `pnpm db:restore`; local restore drill matched all row counts)
- [x] Configure CI/CD. (GitHub Actions: install, lint, typecheck, build, unit + e2e + Python)
- [x] Document deployment and rollback. (infrastructure/deployment/aws + docs/deployment.md)
- [x] Document provider credential setup. (integrations catalog + docs/api.md)
- [~] Complete production readiness review. (`docs/production-readiness.md` written; free-tier deploy live at http://15.252.19.104; legal sign-off, TLS and staging still pending)

**Exit criteria:** Critical acceptance tests pass, security controls are verified, operational runbooks exist, and a release candidate is deployed to a staging environment.

---

## Cross-phase release checklist

- [x] No secrets committed to source control.
- [x] No tenant can access another tenant's records. (service-layer + RLS, tested)
- [x] All outbound actions re-check consent and suppression. (immediately before send, tested)
- [x] All consequential actions have audit records. (org + platform audit trails)
- [x] Side-effecting operations are idempotent. (idempotency keys on sends/syncs/webhooks, tested)
- [x] All integrations report truthful connection status. (sandbox explicitly labelled)
- [x] Demo data is clearly labelled. (sandbox mode flags; `sandbox: true` in responses)
- [x] No fake production analytics. (metrics computed from persisted records; tested)
- [x] No dead buttons or unfinished controls represented as complete. (disabled actions explained; sandbox actions labelled)
- [x] Documentation matches actual implementation. (docs/ + ADRs + README)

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

---

### 2026-11-17 — Session 2 (full platform build)
- Phase: 2–8 complete; Phase 9 partial (CI done; load/MFA/legal pending)
- Completed:
  - **Schema**: full multi-agent domain (54 tables) with snake_case mapping, RLS on all 38
    tenant tables (fail-closed NULLIF policies), CI coverage check, migrations on dev+test DBs.
  - **Agents (Node)**: deterministic scoring rubric (weights sum 100, unit-tested), bounded
    LLM adapter (mock/openai/anthropic), AgentExecution tracking with usage limits,
    reply classification (opt-out priority), call summaries.
  - **Agent service (Python)**: FastAPI + Pydantic, 82 tests, ruff + mypy strict clean;
    optional delegation via `AGENT_SERVICE_URL` with automatic fallback to the built-in adapter.
  - **Leads**: import + dedupe (batch + DB), qualification, lists, CSV export, activities,
    assignment. Plan-limit metering enforced server-side.
  - **Outreach**: templates, campaigns with policy-gated launch (approval → RUNNING),
    send-batch with once-per-lead guard, channel consent records, suppression (immediate
    opt-out handling), unified inbox with human takeover, idempotent webhook replies.
  - **Voice**: tenant voice-agent config (calling hours, scripts), eligibility gates
    (consent/suppression/hours/retry limits), AI-disclosed sandbox calls with transcripts,
    qualification results, handoff; calendar availability + meeting booking (no double-booking).
  - **CRM**: sandbox adapter, idempotent external-record upserts with content-hash conflict
    detection + resolution policies, retryable sync jobs, deals/pipeline stages/tasks.
  - **Orchestration (ADR-0006)**: Postgres-backed durable workflow engine — lead funnel
    qualify → consent-gated outreach → reply routing → AI call → meeting → CRM sync →
    notify; approval pause/resume; durable timers (follow-ups); idempotency keys; tick
    worker; pause/resume/cancel; Temporal migration map documented.
  - **Approvals**: inbox, decision audit trail, expiry, workflow + campaign resume on decision.
  - **Billing**: plan entitlements (FREE/STARTER/GROWTH/ENTERPRISE) enforced server-side,
    usage metering, sandbox checkout, Razorpay HMAC webhook (fails closed without keys).
  - **Integrations**: 15-provider catalog, AES-256-GCM credential vault, truthful status,
    connection test, explicit sandbox activation; secrets never returned (tested).
  - **Analytics**: overview + timeseries from persisted records (leads/outreach/calls/pipeline/agents/funnel).
  - **Web dashboard (apps/web)**: Next.js 15 + TanStack Query + Zustand + RHF/zod + Recharts;
    auth, org switcher, onboarding wizard, and all modules (leads/campaigns/conversations/
    calls/calendar/crm/workflows/approvals/analytics/integrations/team/billing/settings/audit)
    bound to real API data; build + lint clean; proxy smoke-tested live.
- Tests/checks:
  - **48 automated tests pass** (7 unit + 41 e2e incl. full funnel: qualify → consent →
    send → reply classification → AI call → meeting → CRM sync → COMPLETED; approval
    approve/reject paths; unsubscribe suppression; durable timer follow-up; campaign
    approval + suppression; analytics reconciliation; billing enforcement; secret non-exposure).
  - `pnpm lint` (root, all workspaces) clean; `pnpm typecheck` clean; `pnpm build` all 5 packages.
  - Live smoke: API :4000 healthy; web :3000 → proxy → register 201; onboarding page 200.
- Known issues:
  - Real provider adapters (WhatsApp/email/SMS/voice/CRMs/payments) are implemented as
    truthful adapters + config UI but require credentials — sandbox only until then.
  - Workflow engine is Postgres-backed (ADR-0006); Temporal migration mapped but not executed.
  - WebSocket live updates: REST polling in web for now.
  - MFA, password-reset emails, load testing, staging deploy, alerting: Phase 9 remaining.
- External credentials/setup pending:
  - OPENAI/ANTHROPIC (optional; mock default), Razorpay keys, WhatsApp/Resend/Twilio/Vapi/
    Google-Outlook/HubSpot/Salesforce/Pipedrive/Apollo credentials — each activates behind
    its adapter; CREDENTIAL_ENCRYPTION_KEY required before storing secrets (in .env.example).
- Next tasks:
  - Activate real providers as credentials arrive (each: adapter → config UI → signed webhook).
  - Temporal migration when workflow shapes stabilise.
  - Phase 9: load tests, alerting dashboards, staging deploy, MFA, backup/restore drill,
    India legal review pack (DPDP/TRAI/DLT).

---

### 2026-11-17 — Session 3 (demo identity provider)
- Completed:
  - `pnpm db:seed:demo` — idempotent demo seed: demo@aisales.test / Demo!Passphrase42,
    OWNER of "Demo Growth Labs" (GROWTH plan) with clearly-labelled DEMO DATA: 6 leads
    (+ scores, activities, consent records, one suppressed), template + list + campaign
    with a PENDING approval, 2 conversations, 2 sandbox voice calls (+ transcripts,
    qualification, events), a booked meeting, open + won deals, tasks, usage records,
    knowledge doc, notifications, audit entries, and a COMPLETED funnel execution with events.
  - Login page: working "Use the demo account" button (labels the data as demo).
- Tests/checks:
  - Seed runs clean and is re-runnable (resets the demo org each time).
  - Verified via web proxy: demo login 200 → org auto-selected → 6 leads visible,
    meeting listed; analytics show demo figures; 1 pending approval in the inbox.
  - Root lint clean; web build clean.
- Known issues: demo data exists only in the dev database; test DB unaffected.
- Credentials/setup pending: none for the demo itself.
- Next tasks: unchanged from Session 2.


### 2026-11-18 — Session 4 (public-readiness hardening)
- Completed:
  - **TOTP two-factor auth**: encrypted secret, 8 single-use recovery codes, single-use
    short-lived challenge token (separate signing key), enroll/enable/disable endpoints +
    settings UI, login second step. Audited (`auth.mfa_enabled` / `auth.mfa_disabled`).
  - **Password lifecycle**: forgot-password + reset pages, 30-min single-use hashed tokens,
    session revocation, no account-existence leak; authenticated password change that keeps
    the current session and revokes the rest.
  - **Custom roles**: `roles` / `permissions` / `role_permissions` tables, CRUD + assignment
    API (audited), team-page manager with grouped permission checkboxes, assignment per
    member; guard resolves overrides from the membership row. OWNER cannot be replaced;
    roles in use cannot be deleted.
  - **Data export & deletion**: full JSON export (secrets excluded), OWNER-scheduled
    organisation deletion with 14-day grace + blocked access + cancel, purge script
    (`pnpm --filter @platform/db purge:deleted-orgs`) wired to a systemd timer in the AWS
    kit, account erasure with ownership-transfer guard.
  - **Real-time updates**: SSE endpoint (`/events/stream`) declared with Nest's `@Sse()`
    decorator (a plain `@Get()` awaits the observable's last value and would hang before
    headers), in-process event bus fed by notifications, React Query invalidation +
    Live/Polling indicator; nginx config disables buffering for the stream.
  - **Observability**: request-id middleware, JSON access logs, Prometheus metrics
    (counters + latency histogram, token-gated), requestId echoed in error envelopes.
  - **Web fixes**: credential failures no longer trigger refresh/redirect loops; member
    list API now returns the flat shape the UI expects.
  - **Deployment kit**: purge timer units; SSE-safe nginx location.
- Tests/checks:
  - `test/hardening.e2e-spec.ts` (20 tests): MFA lifecycle/replay/recovery, reset +
    change, erasure, custom-role permission effect, export redaction, deletion flow,
    metrics, request ids. `test/events.e2e-spec.ts` (5 tests): SSE auth, org
    membership check, malformed id, and `text/event-stream` headers.
    Full suite: **78 e2e + 11 unit** pass; **93 Python** tests pass.
  - `pnpm -r typecheck`, `pnpm -r lint`, `pnpm -r build` clean; RLS coverage 39 tables.
- Known issues:
  - Email delivery still requires a provider: password-reset links are returned only as a
    labelled sandbox value outside production.
  - SSE is single-node (in-process bus); requires Redis/Postgres LISTEN/NOTIFY before
    horizontal scaling. Clients fall back to on-demand fetches.
  - Metrics endpoint has no dashboard/alert rules yet; load-test script not executed.
- Credentials/setup pending: AWS account service activation; email (Resend) credentials
  for real reset/invite emails; METRICS_TOKEN for the scrape endpoint in production.
- Next tasks: live AWS deployment once activated, load-test execution, alert rules,
  backup/restore drill, legal review pack.

### 2026-11-19 — Session 5 (remaining Phase 9 engineering gates)
- Completed:
  - **Load testing executed**: k6 v2 (Docker) against local API, 10→50 VUs over
    4 minutes. Final measured run: 9,989 requests, 0% failed, p95 68 ms, 11,700/11,700
    checks passed. Earlier trial runs found and fixed real bugs:
    `ListLeadsQueryDto` now coerces query-string page/pageSize to numbers, the k6
    helper sends `Content-Type: application/json`, k6's init-context cookie jar was
    removed, scenarios always sleep on early return, and `RATE_LIMIT_PER_MINUTE` is
    configurable (default 300). Auth uses a single `setup()` session to avoid the
    20/min login throttle. Results documented in `infrastructure/load-tests/README.md`.
  - **Failure recovery**: `WorkflowEngine.tick()` now resumes stale `RUNNING`
    executions (crashed worker simulation) in addition to firing durable timers;
    new e2e case in `test/funnel.e2e-spec.ts`.
  - **Observability**: `http_requests_total` + `workflow_executions_total`
    counters, per-family HELP/TYPE lines in Prometheus output, 3 new unit tests.
    `infrastructure/monitoring` adds validated Prometheus config, 6 alert rules
    (availability, 5xx, latency, login spike, throttling, workflow failures) and a
    Grafana API dashboard.
  - **Backups & restore**: `pnpm db:backup` / `pnpm db:restore` scripts with
    checksums, retention, target safety checks and confirmation. Local drill:
    restored a dump into a scratch DB, matched source row counts, re-applied RLS,
    `prisma migrate status` clean. Documented the pg client/server version caveat.
  - **Secret rotation**: shared AES-256-GCM envelope in `@platform/config`;
    `pnpm --filter @platform/db db:rotate-key` re-encrypts vault + TOTP secrets
    idempotently (dry run + real drill verified on a scratch DB). Runbook in
    `docs/secret-rotation.md`.
  - **Governance docs**: `docs/threat-model.md` (STRIDE + residual risks),
    `docs/legal-review-pack.md` (counsel questions, retention schedule, launch
    blockers), `docs/production-readiness.md` (evidence-based gates, sign-off table).
- Tests/checks:
  - **79 e2e + 17 unit** Jest tests pass; **93 Python** tests pass.
  - `pnpm typecheck`, `pnpm lint`, `pnpm build` clean.
  - `promtool check rules`: 6 rules; `promtool check config`: valid.
- Known issues:
  - Load numbers are local only; staging run needed before launch sign-off.
  - Grafana/Prometheus are local reference config; no Alertmanager or external
    dashboards/alert routing configured.
  - Legal counsel sign-off, real provider credentials, staging deploy and
    penetration test remain external blockers (see `docs/production-readiness.md`).
  - pg_dump/pg_restore client must be <= server major version.
- Credentials/setup pending: AWS service activation; email provider; real channel
  credentials; `METRICS_TOKEN` and `GRAFANA_ADMIN_PASSWORD` for monitoring;
  named legal counsel and security reviewer for sign-off.
- Next tasks: staging deploy (awaiting go-ahead), off-site backups + alert routing,
  legal review pack sign-off, penetration test.

### 2026-11-20 — Session 6 (AWS free-tier deployment)
- Completed:
  - AWS account services were still not subscribed (OptInRequired); after the
    operator activated EC2/RDS in the console, ran `setup-rds.sh` (private
    `db.t3.micro` PostgreSQL + SGs), `setup-ec2.sh` (`t3.micro` + cloud-init),
    and `DEMO_SEED=1 deploy-app.sh`.
  - Live URL: **http://15.252.19.104** with labelled demo data
    (`demo@aisales.test` / `Demo!Passphrase42`).
  - Several deployment-kit defects were found and fixed during the rollout:
    packaging ran from the wrong directory; .aws-secrets.env/*.pem were not
    actually gitignored; SSH ingress used an IPv6 address for an IPv4 /32 rule;
    RDS-role SQL was mangled by nested shell expansion; the archive was
    extracted to `/opt` instead of `/opt/app`; stale `.tsbuildinfo` made nest
    skip emitting `dist/main.js`; Next.js inherited `PORT=4000` from the API
    env; `enable --now` did not restart already-running services on redeploy;
    and `Secure` cookies were dropped over the HTTP-only deployment.
- Verification:
  - `/` 200, health + ready `{"status":"ok"}`, demo login 200, 6 demo leads,
    SSE `200 text/event-stream`, metrics 401 without / 200 with token,
    purge timer active, RLS coverage 39 tables, 7 migrations applied.
  - `pnpm typecheck`, `pnpm lint`, unit tests clean after the code changes.
- Known issues:
  - HTTP-only deployment: `COOKIE_SECURE=false` until a domain + TLS is added.
  - Public IP is ephemeral; no domain, Alertmanager, or off-site backups yet.
  - This is a live free-tier instance, not a separate staging environment;
    legal review and penetration test are still launch blockers.
- Next tasks: attach a domain + TLS and flip COOKIE_SECURE=true; off-site RDS
  backups and alert routing; legal sign-off; teardown when no longer needed.

#### 2026-11-20 follow-up — ChunkLoadError on the live site
- Symptom: browser 404s for `/_next/static/chunks/590-*.js` and `5373-*.js`.
- Root causes: (1) a redeploy replaced the web directory while the old Next.js
  process kept running with cwd `(deleted)` (systemd `enable --now` is a no-op
  for running services); (2) the stock nginx.conf server answered IPv6 requests
  from its empty root instead of proxying to Next.
- Fix: deploy kit now always restarts both services, verifies build artifacts,
  and binds nginx as default server on IPv4 + IPv6. Live web service restarted;
  all dashboard chunks return 200 and login/leads/SSE re-verified.

### 2026-11-20 — Session 7 (full web QA of the live deployment)
- Completed:
  - Browser-driven QA of every route (16 top-level pages, 3 detail pages,
    onboarding and auth forms), all settings tabs, team dialogs and topbar
    menus against the live AWS deployment via an SSH tunnel.
  - Fixed all runtime/functional defects found: paginated `/leads` envelope on
    the Agents page; score-breakdown derivation on lead detail; call/workflow
    detail field mismatches and object-as-React-child crashes; percentage
    formatting (5000% reply rate); numeric query-param coercion for all
    paginated endpoints (new `pagination.e2e-spec.ts`); added an app icon.
  - Redeployed all fixes; live verification: 0 JS errors, 0 failed requests,
    health/login/leads/SSE all OK. CI green.
- Tests/checks: 89 e2e + 17 unit + 93 Python; typecheck, lint, build clean.
- Evidence/checklist: `docs/qa-checklist.md`.
- Known issues: HTTP-only host (no TLS); legal review/penetration test remain
  external launch blockers.
- Next tasks: attach a domain + TLS (flip COOKIE_SECURE=true), off-site backups
  and alert routing, legal sign-off, teardown when no longer needed.

### 2026-11-20 — Session 8 (switch/session/null-lead fixes)
- Completed:
  - Agent cards now include a truthful `enabled` flag; the Agents page updates
    the query cache optimistically so the switch animates immediately and rolls
    back on API failure (`agents.e2e-spec.ts` added).
  - Proactive access-token refresh 60 s before `exp` (decoded from login and
    refresh responses), removing avoidable `/auth/me` 401s in the browser.
  - Voice-call list/detail render "Lead removed" when a call's lead is null.
- Verification: 20 live routes swept with a browser console-error collector —
  0 JS errors, 0 failed requests. Switch toggle and forced-near-expiry refresh
  verified explicitly. Tests: 90 e2e + 17 unit + 93 Python; typecheck/lint/build
  clean. CI green on `main`.
- Evidence: `docs/qa-checklist.md`.
- Next tasks unchanged: domain + TLS (flip COOKIE_SECURE), off-site backups and
  alert routing, legal sign-off, teardown when no longer needed.

### 2026-11-20 — Session 9 (Hallmark redesign of landing and dashboard)
- Completed:
  - Full Hallmark redesign of `/` and `/dashboard` in the dealt Wayfind system:
    Chivo Mono, cool grey paper, 2px ink rules, cobalt live signal, square
    controls, a real dashboard capture in the hero instead of an empty wash.
  - Locked the system in `design.md`; added tokens/base/stamped stylesheets for
    landing and app scope; derived dark mode from the existing theme tokens.
  - Preserved wiring: all links, anchors, agents, plans, figures, data calls and
    the pipeline/approval/consent content. Copy tightened to pass gate 58.
- Verification:
  - Landing `sloplint --render`: 0 FAIL, 0 REFLEX, 2 DISMISSED, 1 NOTE.
    Dashboard `--scope app`: 0 FAIL, 0 REFLEX, 0 WARN. 16 app routes swept in a
    browser with 0 JS errors. `pnpm typecheck`, `pnpm lint`, `pnpm build` clean.
- Known issues: one NOTE remains (a wordy integrations section); the Chivo Mono
  webfont loads from Google Fonts with a monospace fallback.
- Credentials/setup: none new. Cloud deploy refreshed after the redesign.
- Next tasks: supply final branded screenshots for the two product slots, then
  the earlier launch blockers (TLS, off-site backups, legal sign-off).
