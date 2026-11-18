# Deployment

## Local development (Docker Compose)

```bash
cp .env.example .env      # fill secrets (never commit)
pnpm install
pnpm db:up                # Postgres 16 (pgvector) + Redis 7
pnpm db:migrate && pnpm db:rls
pnpm --filter @platform/api start:dev    # API on :4000
pnpm --filter web dev                    # Web on :3000 (proxies /api/v1 -> :4000)
# optional Python agents:
cd apps/agent-service && AGENT_SERVICE_URL=... uv run uvicorn agent_service.main:app --port 8100
```

## Environment variables
All documented in `.env.example` and validated at boot (Zod):

- Core: `NODE_ENV`, `PORT`, `LOG_LEVEL`, `REDIS_URL`
- Database: `DATABASE_URL` (app_owner), `DATABASE_TENANT_URL` (app_user)
- Auth: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, TTLs, `WEB_APP_ORIGIN`
- Agents: `AGENT_LLM_PROVIDER` (mock|openai|anthropic), `AGENT_LLM_MODEL`,
  `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` (optional), `AGENT_SERVICE_URL` (optional)
- Vault: `CREDENTIAL_ENCRYPTION_KEY` (required before storing integration secrets)
- Payments (optional): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- Voice: `APP_BASE_URL` (public API URL used to register provider webhooks)
- Observability: `METRICS_TOKEN` (required to expose `/api/v1/metrics` in production)

## Production topology (recommended start)
- Managed PostgreSQL (with PITR backups) + managed Redis.
- Web (Next.js) behind a CDN/proxy; API (NestJS) horizontally scaled behind an LB;
  both stateless (all durable state in Postgres).
- **Single tick worker**: the workflow timer scan is single-node in v1 — run exactly one
  instance (or add an advisory lock around `engine.tick()` before scaling out).
- Secrets via a manager (SSM/Vault); never in images.
- **Server-Sent Events** (`/api/v1/events/stream`) need `proxy_buffering off` and a long
  read timeout at the proxy; the AWS nginx config already does this. The in-process event
  bus is single-node — add Redis pub/sub (or Postgres LISTEN/NOTIFY) before scaling the API.
- Metrics: scrape `GET /api/v1/metrics` with `Authorization: Bearer $METRICS_TOKEN`
  (Prometheus counters + request latency histogram). Without the token the endpoint is
  404 in production.
- Error correlation: every response carries `x-request-id`; error envelopes echo
  `requestId`, matching the JSON access log line. Sentry/OpenTelemetry remain optional
  additions (no SDK wired yet — see TASKS.md).

## CI/CD
GitHub Actions (`.github/workflows/ci.yml`): lint, typecheck, unit tests, RLS coverage,
and the full e2e suite against an ephemeral Postgres with the two DB roles provisioned.

## Operations runbook (minimum)
- Health: `GET /api/v1/health` (liveness), `GET /api/v1/health/ready` (DB checks both roles).
- Workflow ops: `GET /api/v1/workflows?status=FAILED`, `POST /api/v1/workflows/:id/resume`,
  `POST /api/v1/workflows/tick`.
- Integration health: `GET /api/v1/integrations`, per-provider `POST .../test`.
- Deletion purge: `pnpm --filter @platform/db purge:deleted-orgs` (dry run: `--dry-run`).
  The AWS kit installs it as `aisales-purge.timer` (daily, 14-day grace by default).
- Restore drill: restore Postgres snapshot into staging, `prisma migrate status`, run e2e suite.

## Known production gaps (tracked in TASKS.md Phase 9)
- Real provider adapters (WhatsApp/voice/CRM/payments) need credentials and webhook endpoints.
- Load testing, alerting dashboards, a staging deploy, and a backup/restore drill are not
  yet performed (k6 script exists in `infrastructure/load-tests`).
