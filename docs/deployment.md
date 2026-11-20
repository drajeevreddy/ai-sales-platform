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

- Core: `NODE_ENV`, `PORT`, `LOG_LEVEL`, `REDIS_URL`, `RATE_LIMIT_PER_MINUTE` (per-IP global limit, default 300; raise only for controlled load tests)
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
- Secrets via a manager (SSM/Vault); never in images. The AWS kit generates them
  locally in gitignored `infrastructure/deployment/aws/.aws-secrets.env` and writes
  `/opt/app/.env` on the instance; `METRICS_TOKEN` is included there. Re-running
  `deploy-app.sh` reuses existing JWT/vault/metrics secrets so sessions and encrypted
  data survive redeploys.
- **Server-Sent Events** (`/api/v1/events/stream`) need `proxy_buffering off` and a long
  read timeout at the proxy; the AWS nginx config already does this. The in-process event
  bus is single-node — add Redis pub/sub (or Postgres LISTEN/NOTIFY) before scaling the API.
- Metrics: scrape `GET /api/v1/metrics` with `Authorization: Bearer $METRICS_TOKEN`
  (Prometheus counters + request latency histogram). Without the token the endpoint is
  404 in production.
- Error correlation: every response carries `x-request-id`; error envelopes echo
  `requestId`, matching the JSON access log line. Sentry/OpenTelemetry remain optional
  additions (no SDK wired yet — see TASKS.md).
- Monitoring: `infrastructure/monitoring` provisions Prometheus (scrape config +
  6 alert rules) and Grafana (API dashboard). Rules are validated with `promtool`;
  see `infrastructure/monitoring/README.md`.

## Backups and restore

```bash
# Requires postgresql-client (pg_dump / pg_restore).
pnpm db:backup                      # writes backups/ai_sales_<UTC>.dump + .sha256
# Keep the last 30 locally: BACKUP_KEEP=30 pnpm db:backup
# Off-site copy is the operator's responsibility (e.g. S3 with versioning + Object Lock).

# Restore into an EXPLICIT empty/target database, never DATABASE_URL:
RESTORE_FILE=backups/ai_sales_....dump \
  TARGET_DATABASE_URL=postgresql://app_owner:.../ai_sales_restore \
  pnpm db:restore                   # interactive confirmation requires the db name
# Scripted drill only: CONFIRM_RESTORE=1 pnpm db:restore
DATABASE_URL="$TARGET_DATABASE_URL" DATABASE_RLS_URL="$TARGET_DATABASE_URL" \
  pnpm --filter @platform/db rls:apply   # restore grants/policies (dump omits privileges)
DATABASE_URL="$TARGET_DATABASE_URL" pnpm --filter @platform/db exec prisma migrate status
```

The restore script refuses `postgres` as a target and refuses a target equal to
`DATABASE_URL`. It uses `--clean --if-exists --single-transaction --exit-on-error`.
### Restore drill result (local, 2026-11-19)

- Dump of `ai_sales_platform` restored into a fresh `ai_sales_restore_drill`
  database with `pnpm db:restore` (`--clean --single-transaction`).
- Row counts matched the source exactly: 2 organisations, 108 leads, 4 users,
  1 workflow execution. `prisma migrate status` reported all 7 migrations
  applied; `pnpm --filter @platform/db rls:apply` restored RLS grants/policies.
- A deliberately inserted encrypted credential was rotated with
  `pnpm --filter @platform/db db:rotate-key` (old key → new key), verified by
  decrypting with the new key, and a second run reported "already rotated".
- **Client-version caveat:** pg_dump/pg_restore major version must be <= the
  server version. The local client (v18) cannot restore into Postgres 16; the
  drill used the Postgres 16 client from the `aisales-postgres` container.
  On AWS, use the client matching RDS (or `pg_dump` from a matching container).
- Scratch database and temporary dumps were removed afterwards.

Secret rotation: `docs/secret-rotation.md`; vault/TOTP re-encryption:
`pnpm --filter @platform/db db:rotate-key -- --dry-run` (see runbook).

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
- A staging deploy, off-site backup storage, and external alert routing are not yet
  configured. Load-test results, alerts and the local restore drill are documented in
  `infrastructure/load-tests`, `infrastructure/monitoring` and the TASKS.md session log.
- Overall launch gates are tracked in `docs/production-readiness.md`.

## Live deployment — 2026-11-20 (AWS free tier)

Deployed from `main` with `bash setup-rds.sh`, `bash setup-ec2.sh`, then
`DEMO_SEED=1 bash deploy-app.sh`.

| Item | Value |
| --- | --- |
| Public URL | http://15.252.19.104 |
| Demo login | `demo@aisales.test` / `Demo!Passphrase42` (clearly labelled DEMO DATA) |
| Region | `ap-south-1` (default VPC) |
| Database | RDS `aisales-pg`, `db.t3.micro`, PostgreSQL 18.3, 20 GB gp2, private, 1-day backups |
| App host | EC2 `i-000e1a4e6f764a6c8`, `t3.micro`, Amazon Linux 2023 |
| Security | app SG (SSH from deployer IP only, 80/443 open), RDS SG (5432 from app SG only) |
| Services | `aisales-api`, `aisales-web`, `aisales-purge.timer` (all active) |
| Secrets | generated on the instance in `/opt/app/.env` (mode 600); local copy in gitignored `infrastructure/deployment/aws/.aws-secrets.env` |

Verification performed after deployment:

- `GET /` → 200; `/api/v1/health` and `/api/v1/health/ready` → `{"status":"ok"}`.
- Demo login → 200, org selected, `GET /leads?page=1&pageSize=5` → 200 with 6
  labelled demo leads.
- Auth cookies are httpOnly and sent over the live URL; SSE stream returns
  `200 text/event-stream` with a cookie-authenticated request.
- `/api/v1/metrics` → 401 without token, 200 with `Authorization: Bearer $METRICS_TOKEN`.
- RLS coverage: 39 tenant tables; all 7 migrations applied.
- Deletion-purge timer active.

**Caveat:** this is HTTP-only (no domain/TLS). The kit sets `COOKIE_SECURE=false`
in `/opt/app/.env` so browsers keep auth cookies over plain HTTP. After adding a
domain and certbot, set it back to `true`, update `APP_BASE_URL`/`WEB_APP_ORIGIN`
to HTTPS, and restart `aisales-api`. The public IP is ephemeral (no Elastic IP).

Redeploy after code changes: `bash deploy-app.sh` from
`infrastructure/deployment/aws` (secrets and DB state are preserved; services
are restarted). Stop all charges with `bash teardown.sh`.

### Incident note — stale Next.js process after redeploy (2026-11-20)

Browsers reported `ChunkLoadError` and 404s for `/_next/static/chunks/*` after
several redeploys. Cause: `deploy-app.sh` replaced `/opt/app/apps/web` on each
run but `systemctl enable --now` did not restart the already-running Next.js
process, so its working directory was `(deleted)` and its static-file handler
could not resolve newly built chunks. Fixed by always calling `systemctl
restart aisales-api` / `aisales-web` after each build, adding explicit build
artifact checks, and making nginx the default server on IPv4 **and** IPv6 (the
stock nginx.conf server previously answered IPv6 requests from its own empty
root). After the fix, every chunk referenced by the live dashboard HTML returns
200 and the dashboard, login, leads and SSE flows all pass again. If you ever
see this symptom, `sudo systemctl restart aisales-web` is the immediate remedy.
