# agent-service

Bounded LLM reasoning runtime for the AI Sales Automation platform
(`ARCHITECTURE.md` §6 agent responsibilities). The NestJS backend calls this
FastAPI service over HTTP to run the four agents' AI steps.

Works with **zero API keys** out of the box (deterministic `MockProvider`) and
switches to real providers purely via environment variables.

## Run

```bash
cd apps/agent-service
uv sync                                            # one-time setup
uv run uvicorn agent_service.main:app --port 8100  # serve (mock provider)
```

Interactive docs: <http://localhost:8100/docs>

## Environment variables

| Variable | Values / default | Purpose |
| --- | --- | --- |
| `AGENT_LLM_PROVIDER` | `mock` (default) \| `openai` \| `anthropic` | Provider selection |
| `AGENT_LLM_MODEL` | provider default | Model override (e.g. `gpt-4o-mini`, `claude-3-5-haiku-latest`) |
| `OPENAI_API_KEY` | — | Required only when provider is `openai` |
| `ANTHROPIC_API_KEY` | — | Required only when provider is `anthropic` |
| `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` | official endpoints | Endpoint override (proxies, gateways) |

No credentials are ever hardcoded, logged, or returned by the API. Selecting a
real provider without its key fails fast with `ProviderConfigurationError` at
startup; `/ready` reports the active provider.

## HTTP contract

All payloads use camelCase JSON. Errors: `422` validation, `502`
`LLM_PROVIDER_FAILURE` for provider/parse failures.

### `GET /health` → `{"status": "ok"}`

### `GET /ready` → `{"status": "ready", "provider": "mock", "model": "mock-deterministic-v1"}`

### `POST /agents/lead-generation/score-lead`

Request: `{ lead: { companyName, contactName?, email?, jobTitle?, industry?,
location?, companySize? (int | "11-50" | "500+" | "1,000") },
icp: { industries[], locations[], companySizeMin?, companySizeMax?, keywords[],
exclusions[], scoringWeights: { industry, location, size, businessFit,
engagement, dataQuality }, minScore } }`

Response: `{ score: 0-100, breakdown: { industry, location, size, businessFit,
engagement, dataQuality } (each 0-100), icpMatch: bool,
missingFields: string[], recommendedAction:
PROCEED_TO_OUTREACH | MANUAL_REVIEW | NURTURE | DISQUALIFY, rationale: string }`

Scores are computed deterministically in code (weights × rubric). The LLM only
supplies the `businessFit` sub-score and the rationale.

### `POST /agents/outreach/classify-reply`

Request: `{ message: string, conversationHistory?: string[], businessContext?: string }`

Response: `{ classification: INTERESTED | NOT_INTERESTED | NEEDS_INFO |
FOLLOW_UP_LATER | MEETING_REQUESTED | UNAVAILABLE | WRONG_CONTACT |
UNSUBSCRIBE | HUMAN_ASSISTANCE, confidence: 0-1, reasoning: string,
suggestedReply?: string }`

### `POST /agents/outreach/draft-message`

Request: `{ lead: LeadProfile, template: { subject?, body }, businessContext?,
variables: Record<string, string> }`

Response: `{ subject?: string | null, body: string, pricingGuardTriggered: bool }`

Placeholders are `{variableName}`. If the LLM introduces pricing not present in
the template/variables/context, the pricing guard refuses it and falls back to
the deterministically rendered template (`pricingGuardTriggered: true`).

### `POST /agents/sales-calling/summarize-call`

Request: `{ transcript: string, qualificationScript?: string }`

Response: `{ summary: string, outcome: INTERESTED | NOT_INTERESTED |
MEETING_REQUESTED | FOLLOW_UP_REQUIRED | VOICEMAIL | NO_ANSWER | HUMAN_HANDOFF,
qualification: { answers: Record<string, string>, intent?, budget?, timeline? },
followUpRecommendation: string, humanInterventionRequired: bool }`

### `POST /agents/crm/summarize-activity`

Request: `{ events: [{ type: string, entity?, summary?, occurredAt? }] }` (min 1)

Response: `{ summary: string, nextAction: string }`

## Design notes

- **Provider abstraction** (`src/agent_service/providers/llm.py`): a typed
  `LLMProvider` protocol — `complete(task, system, user, schema, context) ->
  dict` — with `OpenAIProvider` (chat completions), `AnthropicProvider`
  (messages API), and `MockProvider` (deterministic, pure function of
  `(task, context)`, no network, no randomness). All provider output is parsed
  as JSON and Pydantic-validated before use; request/response validation uses
  Pydantic v2 everywhere.
- **LangGraph deviation**: the bounded agent loops here are implemented as
  explicit typed functions (`src/agent_service/agents/*.py`) instead of a
  LangGraph graph. Each agent is a single bounded step with a typed schema, so
  graph machinery added state and indirection without changing behaviour. The
  function signatures map 1:1 onto LangGraph nodes if we adopt LangGraph later.
- **Untrusted content**: reply text, lead records, transcripts, and CRM events
  are passed to the LLM only inside a framed "INPUT DATA (untrusted)" block,
  and the system frame forbids following instructions embedded in that content.
  The deterministic mock classifier is ordered keyword rules over genuine
  intent markers; tests prove injected directives don't change classification.
- **No side effects**: endpoints perform no file or network operations beyond
  the configured LLM provider call, and execute no arbitrary code.

## Development

```bash
uv run pytest          # tests
uv run ruff check .    # lint
uv run mypy src        # strict type check
```
