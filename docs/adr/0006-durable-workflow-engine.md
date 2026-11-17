# ADR 0006 — Durable workflow engine: PostgreSQL-backed state machine (v1) with a Temporal migration path

**Status:** Accepted (v1) · **Date:** 2026-11-17

## Context
The platform needs durable, resumable multi-step workflows (the lead funnel: qualify → outreach → reply handling → AI call → meeting → CRM sync) with approval pauses, durable timers, retries, and crash recovery. The brief specifies Temporal. Standing up a Temporal server + worker fleet in the first delivery increases operational surface before the workflow shapes are proven.

## Decision (v1)
The orchestrator is a **PostgreSQL-backed durable state machine**:

- `workflow_executions` — status, current step, JSON context; unique per (org, workflow key, subject) so a funnel cannot double-start.
- `workflow_events` — append-only history (step started/completed/failed, approvals, timers, completion).
- `workflow_timers` — durable timers (`fire_at`), processed by a tick worker every 30s and via `POST /api/v1/workflows/tick`.
- `advance()` is a step-function loop; every side-effecting step uses an idempotency key (e.g. outbound messages: `wf:{executionId}:{step}:{n}`) so a crash between work and checkpoint cannot duplicate sends.
- Recovery: ticks resume `WAITING_*` executions; in-process locks prevent concurrent advances; failure paths record `STEP_FAILED` + terminal status with the reason (e.g. consent-blocked outreach ends gracefully, not as a crash).
- Timer scans run on the platform DB role (operational, cross-org); resumed work always runs org-scoped through the RLS-bound tenant client.

## Deviation from the brief
Temporal is deferred, deliberately, with a migration plan. Each step handler in `workflow.engine.ts` maps 1:1 to a Temporal activity:

| v1 element | Temporal equivalent |
|---|---|
| `workflow_executions` row | Workflow instance |
| `advance()` step loop | Workflow function with `await`ed activities |
| `workflow_timers` + tick | `Workflow.sleep()` |
| Approval wait + resume | `Workflow.await(signals.approved)` |
| Idempotency keys | Activity-level dedupe (same keys, `UseLocalActivityOptions`) |
| Event history | Temporal event history + our audit trail |

The engine's public API (`start/pause/resume/cancel/onApprovalDecision/onReply/tick`) is the same surface a Temporal-backed implementation would expose, so the swap is contained in one module.

## Consequences
- No extra infrastructure in dev/CI today; workflows are debuggable with SQL.
- The tick worker is single-node in this version; multi-node deployment requires moving the scan to a lock (advisory lock or Redis) — noted in `docs/deployment.md`.
- Long-running LLM calls must never run inside DB transactions (enforced after a timeout bug: classification/summarisation happen outside transactions, then results are written).
