# API load test (k6)

`k6-load.js` exercises the NestJS API on `:4000` with a realistic mix of public,
session and authenticated traffic.

**Status: executed locally on 2026-11-19** against the API on `:4000` with a
local Postgres. See "Measured result" below. Staging/production numbers will
differ — re-run there before sign-off.

## What it does

A single shared traffic profile ramps **10 VUs for 30s → 50 VUs over 1m →
50 VUs for 2m → back to 0 over 30s**. Four scenarios split those VU counts
proportionally (20% health check, 20% register+login session flow, 40%
authenticated reads, 20% lead import), so the aggregate stage counts are exactly
10 → 50 → 50 → 0.

| Scenario | Requests |
| --- | --- |
| `health_check` | `GET /api/v1/health` |
| `session_flow` | `POST /api/v1/auth/register` + `POST /api/v1/auth/login` (or `login` only with demo credentials) |
| `authenticated_reads` | `GET /api/v1/leads`, `GET /api/v1/analytics/overview` |
| `lead_import` | `POST /api/v1/leads/import` with one batch of 10 rows |

Authenticated requests send both the `at` access token as a Bearer header and
the `X-Organisation-Id` header required by the organisation guard; a k6 cookie
jar is used as well. Thresholds: **p95 request duration < 800 ms** and
**failed-request rate < 1%** (`http_req_duration`, `http_req_failed`).

## Install k6

Fedora / RHEL:

```bash
sudo dnf install -y 'dnf-command(config-manager)'
sudo dnf config-manager --add-repo https://dl.k6.io/rpm/repo
sudo dnf install -y k6
```

macOS:

```bash
brew install k6
```

Docker (no local install):

```bash
# Linux (reach the host API directly):
docker run --rm --network host grafana/k6 run - <k6-load.js
# macOS/Windows (use host.docker.internal):
docker run --rm grafana/k6 run -e BASE_URL=http://host.docker.internal:4000 - <k6-load.js
```

## Run

Local (API must be running on `:4000`):

```bash
cd infrastructure/load-tests
BASE_URL=http://localhost:4000 k6 run k6-load.js
```

The API's global per-IP limit is 300 req/min by default; 50 VUs from one host
will exceed it. For a controlled local run, start the API with
`RATE_LIMIT_PER_MINUTE=2000` (this env var is validated in `.env.example`).
Auth route limits (20/min) remain in force; `setup()` authenticates once and
shares the session with read/write VUs.

Staging with an existing demo user (preferred — avoids registration throttling):

```bash
BASE_URL=https://staging.example.com \
DEMO_EMAIL=... \
DEMO_PASSWORD=... \
k6 run k6-load.js
```

Supply `DEMO_EMAIL`/`DEMO_PASSWORD` from your shell, CI secret store or secret
manager. **They are never stored in these files.** With no credentials set, the
script registers a fresh throwaway user per VU using a generated `example.test`
email and a fixed throwaway password — this WRITES to the target database, so
only run it against a disposable local or staging database, never production.

### Measured result (local, 2026-11-19)

Command: `docker run --rm -i --network host -e BASE_URL=http://localhost:4000
-e DEMO_EMAIL=... -e DEMO_PASSWORD=... grafana/k6 run - < k6-load.js`
(k6 v2 via `grafana/k6:latest`; API started with `RATE_LIMIT_PER_MINUTE=2000`).

| Measure | Result |
| --- | --- |
| Traffic shape | 10 VUs/30s → 50 VUs/1m → 50 VUs/2m → 0/30s (4m00.7s) |
| Requests | 9,989 (41.5 req/s) |
| `http_req_failed` | **0.00%** (threshold <1%) |
| Request duration p95 | **68.35 ms** (threshold <800 ms); max 722.97 ms |
| Checks | 11,700 / 11,700 passed (100%) |
| `session_success` | 100% (1,712 samples) |

The first two trial runs exposed real defects, all fixed before the measured
run: query-string pagination values were not coerced to numbers (400 on
`GET /leads`), the POST helper omitted `Content-Type: application/json` (400 on
lead import), the load helper created a cookie jar in k6's init context (k6 v2
rejects it), VUs that failed authentication returned without sleeping (a tight
loop), and the global rate limiter was not configurable. `RATE_LIMIT_PER_MINUTE`
now defaults to 300 in production and is only raised for this test.

### Failure recovery

Workflow crash recovery is covered by `apps/api/test/funnel.e2e-spec.ts`:
an execution is forced into a stale `RUNNING` state and `POST /workflows/tick`
resumes it from its last persisted step. Durable-timer firing and approval
pause/resume are covered by the other funnel tests.

### Caveats

- **Registration/login throttling:** the API limits `register` and `login` to
  **20 requests per minute per route**. With demo credentials `setup()` logs in
  once; without them, fresh-user mode will produce `429`s. The script retries
  429/5xx with short backoff, but excess 429s still count toward the `<1%`
  threshold.
- The lead-import scenario writes test leads every iteration (API dedupe limits
  duplication). Run against a database you can reset.
- k6 thresholds are global; a slow auth call is included in p95 just like a
  cache-friendly health check. Tags (`endpoint`, `scenario`) in the summary let
  you break the numbers down.

## What to watch during a run

- **k6 summary:** `http_req_duration` p95 against the 800 ms target,
  `http_req_failed` against 1%, `session_success` for auth health, and the
  per-`endpoint` tag breakdown.
- **API logs:** watch for `429` (throttling), `401`/`403` (auth or missing/invalid
  `X-Organisation-Id`), and any `500`s or slow-query warnings.
- **Database:** CPU utilisation, active connections, lock waits and p95 query
  time — the analytics overview and lead import are the heaviest paths.
- **Host:** API process memory and event-loop lag; if the API saturates before
  50 VUs, that is itself a valid finding.

Stop early with `Ctrl+C`; k6 will still print a summary of the partial run.
