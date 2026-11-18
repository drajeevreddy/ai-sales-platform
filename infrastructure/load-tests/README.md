# API load test (k6)

`k6-load.js` exercises the NestJS API on `:4000` with a realistic mix of public,
session and authenticated traffic.

**Status: this script has NOT been executed.** There is no live local/staging
environment available in this workspace, so it has not been run or calibrated.
Treat the thresholds below as targets to verify on first real run, not as
measured results. It is ready to run once an environment is up.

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

### Caveats

- **Registration/login throttling:** the API limits `register` and `login` to
  **20 requests per minute per route**. With tens of VUs authenticating at once,
  fresh-user mode will produce `429` responses. The script retries 429/5xx with
  short backoff, but excess 429s still count toward the `<1%` error threshold.
  Use `DEMO_EMAIL`/`DEMO_PASSWORD` for a clean measurement run.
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
