# Production readiness review

Last assessed 2026-11-19. This review is evidence-based: each gate points to
the test, script, or document that demonstrates it. **Overall status:
CONDITIONAL — not cleared for public launch** until the blocking gates below
are closed by an operator. Deployment to AWS remains parked pending an explicit
go-ahead.

## Gates

| Gate | Status | Evidence |
| --- | --- | --- |
| Tenant isolation | PASS | `test/tenancy.e2e-spec.ts`, 39-table RLS + `scripts/verify-rls.sh` in CI |
| Authentication & sessions | PASS | 78 e2e tests incl. MFA replay/recovery, refresh reuse detection, reset/erasure |
| RBAC & privileged operations | PASS | `test/rbac.e2e-spec.ts`, `test/hardening.e2e-spec.ts` (custom roles) |
| Consent / suppression before sends | PASS | `test/funnel.e2e-spec.ts` blocked-outreach path |
| Durable workflows + approvals | PASS | `test/funnel.e2e-spec.ts` (pause, resume, timers, recovery) |
| Idempotency / webhook verification | PASS | `test/omnidim.e2e-spec.ts`, webhook dedupe |
| Analytics from persisted data | PASS | analytics module tests; no fabricated metrics |
| Server-side plan limits | PASS | billing/usage tests |
| CI (lint, typecheck, build, tests, RLS) | PASS | GitHub Actions green on `main` |
| Browser QA of every live route/interaction | PASS | `docs/qa-checklist.md` — 0 JS errors, 0 failed requests |
| Load & failure-recovery | SEE `load-tests/README.md` | k6 run recorded (10→50 VUs); thresholds result documented there |
| Metrics + alert rules | PASS (local) | `infrastructure/monitoring` validated with `promtool` (6 rules) |
| Backup & restore drill | SEE `docs/deployment.md` | `pnpm db:backup` / `pnpm db:restore`, drill result recorded there |
| Structured logs + correlation | PASS | `x-request-id`, JSON access logs, error envelope requestId |
| Threat model | PASS (engineering) | `docs/threat-model.md`; residual risks listed |
| Secret storage + rotation runbook | PASS | `docs/secret-rotation.md`, `pnpm --filter @platform/db db:rotate-key` |
| Data export / deletion | PASS | JSON export redaction, 14-day grace + purge timer, account erasure |
| Provider credentials for real channels | BLOCKED | Needs tenant credentials; sandbox adapters labelled in UI |
| Email delivery | BLOCKED | Needs an email provider; reset tokens are sandbox-only outside production |
| Sentry / OpenTelemetry SDKs | NOT WIRED | Optional; request-id correlation is in place |
| Legal / privacy review | BLOCKED | `docs/legal-review-pack.md` — no counsel sign-off obtained |
| Live free-tier deployment | PASS (HTTP) | `docs/deployment.md` — live at http://15.252.19.104, health/ready/login/SSE/metrics verified; TLS + staging still pending |
| Penetration test | NOT DONE | External review required |

## Blocking gates for a public launch

1. Legal sign-off and published privacy/terms documents.
2. Real provider credentials validated in a staging environment (sandbox stays
   labelled until then).
3. TLS on the live host (set `COOKIE_SECURE=true`) and a separate staging deploy with `METRICS_TOKEN`, alert routing, and off-site backups.
4. Backup/restore drill repeated on the staging database (RDS snapshot).
5. Named operator sign-off on `docs/threat-model.md` residual risks.

## Sign-off (to be completed by humans)

| Role | Name | Date | Decision |
| --- | --- | --- | --- |
| Engineering owner |  |  |  |
| Security reviewer |  |  |  |
| Legal / privacy counsel |  |  |  |
| Operations owner |  |  |  |

No automated check in this repository can substitute for these sign-offs.
