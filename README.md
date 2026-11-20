# AI Sales Platform

A production-grade, multi-tenant **AI Sales Automation SaaS**. Four specialised agents —
Lead Generation, Outreach, Sales Calling, and CRM Integration — execute a business's
entire sales funnel through a durable orchestrator, with human approval gates,
channel-specific consent enforcement, and a full audit trail.

> **Status:** Phases 0–8 complete and tested. Real provider integrations ship as
> adapters behind configuration; the platform is fully functional in **sandbox mode**
> with zero API keys. A public landing page, complete dashboard, and AWS free-tier
> deployment kit are included. See [TASKS.md](TASKS.md) for exact status.

---

## What it does

```
CSV / provider → Lead Generation → Outreach → Sales Calling → CRM Integration → Analytics
   (import)      (qualify+score)  (consent-     (AI-disclosed    (idempotent    (real DB
                                  checked send)  voice + meeting)  sync)         metrics)
```

- **Multi-tenancy**: membership-derived org access, PostgreSQL Row-Level Security on
  38 tenant tables, two-role DB model (`app_owner` platform / `app_user` runtime).
- **Authentication**: Argon2id passwords, JWT access tokens, rotating refresh tokens
  with reuse detection, server-side RBAC (OWNER / ADMIN / MEMBER / VIEWER).
- **Human control**: approval policies pause the workflow; decisions are attributable,
  timestamped, and audited; workflows support pause / resume / cancel / recovery.
- **Communication safety**: per-channel consent records, suppression lists, instant
  opt-out handling, calling-hours and retry policies, AI identity disclosure.
- **Billing**: plan entitlements enforced server-side, usage metering, sandbox checkout,
  Razorpay webhook with HMAC verification (fails closed without keys).
- **Observability**: structured logs, audit trail, agent/workflow execution history,
  health and readiness endpoints, OpenAPI docs.

## Four agents

| Agent | Responsibility |
|---|---|
| **Lead Generation** | Import/dedupe/enrich, ICP qualification, transparent configurable scoring (weights sum to 100), list building |
| **Outreach** | Consent-checked email/WhatsApp/SMS sends, reply classification (9 outcomes), follow-up sequences, human takeover |
| **Sales Calling** | Eligibility gates, AI-disclosed calls, qualification scripts, objection handling, meeting booking, handoff |
| **CRM Integration** | Contacts/deals/activities sync with external-ID mappings, conflict policies, retries, manual resync |

See [docs/agents.md](docs/agents.md) for the full contract, including OmniDimension
(a real voice provider: asynchronous dispatch + token-verified post-call webhook).

---

## Quick start

Prerequisites: **Node 22+**, **pnpm 12**, **Docker + Compose**, Python 3.12 + `uv`
(only for the optional agent service).

```bash
cp .env.example .env          # fill secrets (never commit .env)
pnpm install
pnpm db:up                    # PostgreSQL 16 (pgvector) + Redis 7
pnpm db:migrate               # apply migrations
pnpm db:rls                   # RLS policies + runtime grants
pnpm db:seed:demo             # optional: demo identity + labelled DEMO DATA
pnpm --filter @platform/api start:dev    # API   → http://localhost:4000/api/v1
pnpm --filter web dev                     # Web   → http://localhost:3000
```

**Demo login** (after seeding): open `http://localhost:3000/login` and press
**“Use the demo account”**, or sign in manually:

```
demo@aisales.test  /  Demo!Passphrase42
```

The demo organisation includes 6 scored leads, consent records, a suppressed opt-out,
a pending campaign approval, conversations, sandbox call transcripts, a booked meeting,
open/won deals, tasks, usage records, notifications, and a completed funnel execution.
All demo data is labelled `DEMO DATA` / `demo_seed`.

### Optional: Python agent service

```bash
cd apps/agent-service
uv run uvicorn agent_service.main:app --port 8100
# set AGENT_SERVICE_URL=http://localhost:8100 in .env to delegate bounded reasoning
```

With no LLM keys the built-in deterministic mock provider is used; scoring is computed
by code, the model only supplies a clamped business-fit sub-score and rationale.

---

## Verification

```bash
pnpm lint                    # ESLint across all workspaces
pnpm typecheck               # strict TypeScript
pnpm test:unit               # 7 unit tests (RBAC matrix)
pnpm db:test:setup           # migrate + RLS the test database
pnpm test:e2e                # 53 e2e tests incl. the complete four-agent funnel
cd apps/agent-service && uv run pytest   # 82 Python agent tests
bash packages/db/scripts/verify-rls.sh   # CI gate: RLS coverage of tenant tables
```

The e2e suite proves the full funnel: import → qualify → consent-gated outreach →
reply classification → AI call → meeting → CRM sync → completion, plus approval
approve/reject paths, durable-timer follow-ups, opt-out suppression, campaign gating,
billing enforcement, secret non-exposure, and OmniDimension webhook handling.
CI runs all of this via [.github/workflows/ci.yml](.github/workflows/ci.yml).

---

## Architecture

```
apps/
  web/             Next.js 15 dashboard + public landing page
  api/             NestJS REST API (/api/v1, Swagger at /docs)
  agent-service/   FastAPI + Pydantic bounded agent reasoning (optional)
packages/
  db/              Prisma schema, migrations, RLS policies, demo seed
  config/          Permission matrix + plan entitlements
  shared-types/    Typed API contracts
database/seeds/    Seed placeholders (demo seeder lives in packages/db)
infrastructure/    Docker init + AWS deployment kit
docs/              Architecture, API, agents, database, security, deployment, ADRs
```

Key design decisions are recorded as ADRs in [docs/adr](docs/adr):

- **ADR-0002** — two-role tenant isolation + RLS
- **ADR-0004** — JWT + rotating refresh sessions
- **ADR-0006** — Postgres-backed durable workflow engine (with a Temporal migration
  map — the step functions correspond 1:1 to Temporal activities)
- **ADR-0005** — system role matrix with per-organisation custom roles on top

All provider integrations are replaceable adapters; credentials are encrypted with
AES-256-GCM in the vault and never returned to browsers. See [docs/api.md](docs/api.md)
and [docs/api-contract-v1.md](docs/api-contract-v1.md) for endpoints.

---

## Deployment

### Local / self-hosted
Docker Compose provisions PostgreSQL and Redis. Run the commands above; the API is
stateless and all durable state lives in Postgres (workflows, timers, events).

### AWS free tier
A live free-tier deployment is running at **http://15.252.19.104** (demo login:
`demo@aisales.test` / `Demo!Passphrase42`, clearly labelled DEMO DATA). It is
HTTP-only until a domain + TLS is attached. A complete, cost-guarded deployment kit lives in
[`infrastructure/deployment/aws`](infrastructure/deployment/aws) — RDS db.t3.micro +
EC2 t3.micro, nginx, systemd services, migrations + RLS, and a teardown script.

```bash
cd infrastructure/deployment/aws
bash setup-rds.sh && bash setup-ec2.sh && bash deploy-app.sh
bash teardown.sh   # stops all charges
```

⚠️ A brand-new AWS account must subscribe EC2/RDS **once from the AWS console**
(there is no CLI for this). The scripts detect this and fail early with instructions.
Full runbook, free-tier caveats (newer accounts may be credits-based), and TLS steps:
[docs/deployment.md](docs/deployment.md).

---

## Honest status

**Implemented & tested:** tenancy, auth (TOTP MFA, password reset/change, session
revocation), RBAC + per-organisation custom roles, onboarding, scoring, campaigns
with approval gates, consent/suppression, sandbox voice + calendar, CRM sandbox sync,
durable orchestration with approvals/timers/recovery, server-side billing limits,
analytics, integrations vault with OmniDimension, data export + scheduled deletion,
real-time SSE updates, Prometheus metrics with request correlation, landing page,
dashboard, Prometheus alerts/Grafana dashboard, backup/restore tooling and secret
rotation. Test suite: 90 e2e + 17 unit + 93 Python (incl. AI evaluation harness).
Load test: 9,989 requests at 10–50 VUs, 0% failures, p95 68 ms (local; see
`infrastructure/load-tests/README.md`).

**Configured but awaiting credentials:** real WhatsApp/email/SMS/voice/CRM/payment
adapters activate only once connected and tested — the UI never claims they work
before then. Without an email provider, password-reset links are shown as an
explicit sandbox value instead of being emailed.

**Design system:** Hallmark Wayfind, locked in [`design.md`](design.md); browser QA evidence in `docs/qa-checklist.md`.

**Governance:** engineering threat model (`docs/threat-model.md`), secret-rotation
runbook (`docs/secret-rotation.md`), legal-review pack (`docs/legal-review-pack.md`)
and evidence-based readiness gates (`docs/production-readiness.md`).

**Pending (tracked in [TASKS.md](TASKS.md)):** a live/staging deployment (parked),
external alert routing and off-site backups, Temporal replacement of the v1 engine
(ADR-0006), counsel sign-off on the legal pack, and a penetration test. See
`docs/production-readiness.md` for the launch blockers.

## License
Private repository — all rights reserved.
