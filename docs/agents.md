# Agents

Four specialised agents coordinate through the workflow engine. Each has a narrow
responsibility, typed inputs/outputs, execution limits, audit records, and sandbox
behaviour that is always clearly labelled.

## Where the logic lives

| Layer | Location | Role |
|---|---|---|
| Orchestration + business rules | `apps/api/src/workflows` | Durable state machine (ADR-0006) |
| Agent business logic (Node) | `apps/api/src/agents` | Deterministic scoring rubric, classification, summaries; AgentExecution records |
| LLM adapter | `apps/api/src/llm` | Mock (default) / OpenAI / Anthropic providers |
| Agent service (Python, optional) | `apps/agent-service` | FastAPI + Pydantic runtime; 82 tests, strict mypy. Enabled with `AGENT_SERVICE_URL` |

When `AGENT_SERVICE_URL` is set, classification/summarisation delegate to the Python
service and fall back to the built-in adapter on any failure. With no LLM credentials,
the deterministic mock provider keeps the entire platform functional — and sandbox
outputs are labelled `sandbox: true` in API responses.

## Agent responsibilities

### 1. Lead Generation Agent
- Imports CSV/manual rows with normalisation and per-organisation dedupe.
- Scores leads with a **pure, unit-tested rubric** (configurable weights summing to 100:
  industry 25 / location 15 / size 15 / businessFit 20 / engagement 15 / dataQuality 10).
- LLM contributes only the business-fit sub-score and rationale; output is clamped
  and validated — a misbehaving model cannot corrupt the score.
- ICP match → `QUALIFIED`, else `NEEDS_REVIEW`. Missing fields are surfaced.

### 2. Outreach Agent
- Sends only after re-checking suppression, channel-specific consent, and plan limits
  immediately before each send (never trusting earlier checks).
- Classifies inbound replies into the nine contract categories; **unsubscribe language
  always wins** and suppresses the contact immediately.
- Campaigns launch behind the tenant's approval policy; sends are once-per-lead-per-campaign.

### 3. Sales Calling Agent
- Eligibility gate: phone present, voice consent granted, approved calling hours,
  not suppressed, ≤3 attempts per 24h.
- Always discloses it is an AI assistant; never impersonates a human.
- Sandbox provider runs the full call lifecycle synchronously; qualification answers,
  transcript, summary, and outcome are persisted. Human handoff creates tasks + notifications.
- Meeting booking only into offered free slots (no double-booking).

### 4. CRM Integration Agent
- Adapter seam with a sandbox provider (HubSpot/Salesforce/Pipedrive adapters activate
  with credentials only — never simulated as connected).
- Idempotent upserts keyed by external-record mappings; conflict detection via content
  hashes with a resolution policy (CRM_WINS default, MANUAL supported); retryable sync jobs.

## Evaluations and safety

- Prompt injection: inbound content is framed as untrusted data; the Python service has
  tests proving injected instructions do not change classifications; opt-out priority is enforced.
- Structured outputs: every agent output is schema-validated (Pydantic in Python, zod-style
  narrowing + clamping in Node).
- Every agent run is recorded in `agent_executions` (+ logs) with tokens and status, and
  counted against plan limits.
- Mock provider is deterministic → integration tests are stable and CI needs no API keys.

## Voice providers

Two interchangeable voice paths behind the same eligibility gates:

- **Sandbox** (default): simulated full-lifecycle calls, clearly labelled — the whole
  funnel is testable with zero credentials.
- **OmniDimension** (real): dispatches via `POST /calls/dispatch` (Bearer key stored
  encrypted in the credential vault) and completes via OmniDimension's post-call
  webhook. OmniDimension does not sign webhook payloads, so authenticity is enforced
  with a per-organisation secret token in the webhook URL path plus org+call-record
  validation; events are stored idempotently. Requires `APP_BASE_URL` so the platform
  can register a reachable webhook URL. Summary, full conversation (transcript),
  extracted variables, and sentiment from the payload land on the call record;
  qualification answers are persisted when provided. The funnel defers meeting
  booking for real-provider calls until the webhook reports completion.
