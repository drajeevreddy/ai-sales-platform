# Monitoring stack (local / reference)

Prometheus + Grafana provisioning for the API's `/api/v1/metrics` endpoint. It is
a reference configuration you can also copy into a managed Prometheus/Grafana
instance; no credential is baked into these files.

## Start

```bash
# From the repo root, `pnpm monitoring:up` is equivalent to `docker compose up -d`.
cd infrastructure/monitoring
# The API must expose metrics: set METRICS_TOKEN in the API environment and
# restart it. In production, /metrics returns 404 when the token is unset.
printf '%s' "$METRICS_TOKEN" > metrics_token      # gitignored; no trailing newline required
chmod 644 metrics_token                           # the Prometheus container runs as 'nobody'
export GRAFANA_ADMIN_PASSWORD='choose-a-local-password'
docker compose up -d
```

- Prometheus: http://localhost:9090 (targets, `/alerts`, rule explorer)
- Grafana: http://localhost:3001 (admin / `$GRAFANA_ADMIN_PASSWORD`), dashboard
  **AI Sales Platform — API** under the `AI Sales Platform` folder.

The scrape target is `host.docker.internal:4000` (the API on your host). Change
`prometheus.yml` when the API runs elsewhere. The stack binds to loopback only.

## Metrics and alerts

| Metric | Source | Used by |
| --- | --- | --- |
| `platform_uptime_seconds` | `MetricsService` | uptime panel |
| `http_requests_total{route,method,status}` | `TelemetryMiddleware` | request rate, 5xx, auth-failure and throttling alerts |
| `http_request_duration_ms_bucket` | `TelemetryMiddleware` | p50/p95 latency panel and latency alert |
| `workflow_executions_total{outcome,step?}` | `WorkflowEngine` | workflow failure alert |

`alerts.yml` rules:

- `ApiUnavailable` — target down for 2m (critical).
- `ApiHighErrorRate` — 5xx share > 2% for 5m (critical).
- `ApiHighLatency` — p95 > 800ms for 10m (warning).
- `AuthFailureSpike` — > 1 failed login/s for 5m (warning).
- `RateLimitSpike` — > 2 throttled requests/s for 5m (info).
- `WorkflowFailures` — > 3 failed executions in 15m (warning).

Without Alertmanager, rules still appear in Prometheus `/alerts`. To route
them, add an `alerting.alertmanagers` block to `prometheus.yml`.

## Validation

```bash
# The rule file alone:
docker run --rm -i --entrypoint promtool prom/prometheus:v3.6.0 \
  check rules /dev/stdin < alerts.yml

# The full scrape config (needs the token file present at the mounted path):
mkdir -p secrets && cp metrics_token secrets/metrics_token
docker run --rm -v "$PWD":/etc/prometheus:Z -w /etc/prometheus \
  --entrypoint promtool prom/prometheus:v3.6.0 check config prometheus.yml
rm -rf secrets
```

Both checks pass in this repository (6 rules, valid scrape config). The `:Z`
suffix is for SELinux systems such as Fedora; harmless elsewhere.

## Production notes

- Keep `METRICS_TOKEN` in your secret manager; mount it as a file, never as a
  query parameter in a public URL.
- These are application-level alerts. Add infrastructure alerts (disk, memory,
  Postgres connections/replication, TLS expiry) in the platform's own monitoring.
- SSE connections are long-lived: scrape latency metrics from the API, not from
  an L7 log that waits for the response to finish.
