# ARCHITECTURE.md

## 1. Product overview

A multi-tenant SaaS platform that automates a business sales funnel:

1. Discover and import prospects.
2. Enrich, deduplicate, qualify, and score leads.
3. Engage eligible prospects through approved messaging channels.
4. Conduct AI-assisted voice conversations and qualify prospects.
5. Schedule meetings.
6. Synchronise activity and outcomes into CRM systems.
7. Measure funnel performance and operating cost.

The system is autonomous only within tenant-configured policies. Human approval, takeover, pause, and cancellation are first-class capabilities.

## 2. Architecture principles

- Modular monorepo first; split services only when operationally justified.
- PostgreSQL is the source of truth for business data.
- Temporal provides durable workflow execution.
- LangGraph provides bounded AI reasoning inside workflow activities.
- All provider integrations are replaceable adapters.
- Tenant isolation is enforced at API, service, query, and database layers.
- External content and model output are untrusted until validated.
- All outbound communication is subject to consent, suppression, policy, and provider checks.
- Production metrics must be derived from persisted events and records.

## 3. High-level system

```mermaid
flowchart TD
    U[Business users] --> WEB[Next.js web app]
    WEB --> API[NestJS API]
    API --> DB[(PostgreSQL)]
    API --> REDIS[(Redis)]
    API --> T[Temporal]
    T --> W[Workflow workers]
    W --> LG[LangGraph agent runtime]
    LG --> L[Lead Generation Agent]
    LG --> O[Outreach Agent]
    LG --> S[Sales Calling Agent]
    LG --> C[CRM Integration Agent]
    L --> P[Lead data providers]
    O --> M[WhatsApp / Email / SMS]
    S --> V[Voice provider]
    S --> CAL[Calendar providers]
    C --> CRM[HubSpot / Salesforce / Pipedrive]
    API --> OBJ[(Object storage)]
    API --> OBS[Logs / traces / metrics]
    W --> OBS
    LG --> OBS
```

## 4. Recommended stack

### Web
- Next.js App Router, React, TypeScript strict mode.
- Tailwind CSS and shadcn/ui.
- TanStack Query for server state.
- Zustand only for genuinely shared client state.
- React Hook Form and Zod.
- Recharts for data visualisation.
- React Flow for workflow visualisation.

### API
- Node.js and NestJS.
- REST API under `/api/v1`.
- OpenAPI/Swagger.
- WebSocket gateway for live execution and notification updates.
- Server-side RBAC and organisation membership enforcement.

### Agent runtime
- Python and FastAPI.
- LangGraph for bounded agent execution.
- Pydantic schemas for all agent inputs and outputs.
- Provider-independent LLM interface for OpenAI, Anthropic, and Google models.
- Explicit tool registry with least-privilege access.

### Durable execution and infrastructure
- Temporal for long-running workflows, timers, approval waits, retries, and recovery.
- Redis for cache, rate limits, and ephemeral coordination—not as the source of truth.
- Docker and Docker Compose for local development.
- GitHub Actions for CI.
- OpenTelemetry and Sentry for observability.
- Cloud deployment using managed services where practical.

### Data
- PostgreSQL as primary relational database.
- pgvector only where semantic retrieval is needed.
- Prisma for TypeScript data access, with reviewed SQL migrations for RLS and advanced database features.
- S3-compatible object storage for documents and permitted recordings.

## 5. Monorepo boundaries

```text
apps/
  web/                 Next.js user interface
  api/                 NestJS product and integration API
  agent-service/       FastAPI + LangGraph runtime
  workflow-worker/     Temporal workers and activities
packages/
  shared-types/        Shared API/event contracts
  validation/          Shared validation schemas where practical
  ui/                  Reusable frontend components
  config/               Shared lint, TypeScript, and tooling config
  sdk/                  Typed API client
database/
  migrations/
  seeds/
  schema/
infrastructure/
  docker/
  terraform/
  monitoring/
  deployment/
docs/
```

Avoid circular dependencies. Domain modules expose application services and typed contracts; other modules call those contracts rather than reaching into internal tables or implementation details.

## 6. Four-agent responsibilities

### 6.1 Lead Generation Agent

**Purpose:** Find and prepare prospects from authorised sources and user-provided data.

Responsibilities:
- Search through approved provider adapters.
- Import user-provided CSV files.
- Enrich company and business records where permitted.
- Normalise fields and deduplicate.
- Evaluate tenant-configured ICP criteria.
- Calculate configurable lead scores.
- Return structured qualification and provenance data.

Output should include lead identity, source, enrichment timestamp, ICP match, score, qualification status, missing fields, and recommended next action.

Do not bypass access controls or platform terms, or collect personal data without a valid lawful basis.

### 6.2 Outreach Agent

**Purpose:** Engage eligible prospects and classify replies.

Initial channel adapters:
- WhatsApp Business Platform.
- Email provider.
- SMS provider.

Responsibilities:
- Select approved templates and channel.
- Personalise from authorised tenant context.
- Check consent, suppression, channel eligibility, campaign limits, and approval policy.
- Send idempotently.
- Process inbound webhooks.
- Classify replies into interested, not interested, more information, follow up later, meeting requested, wrong contact, unsubscribe, or human assistance.
- Schedule only policy-compliant follow-ups.

Never message a suppressed or opted-out contact.

### 6.3 Sales Calling Agent

**Purpose:** Conduct AI-disclosed voice interactions, qualify prospects, and coordinate meetings.

Use a provider adapter, initially Vapi or another selected voice provider, with optional Twilio Voice integration.

Responsibilities:
- Verify eligibility and consent before a call.
- Identify itself as an AI assistant.
- Use tenant-approved scripts and knowledge.
- Capture qualification answers.
- Avoid unsupported promises.
- Provide human handoff.
- Respect calling windows and retry policies.
- Summarise outcomes.
- Check calendar availability and book only after confirmation.

### 6.4 CRM Integration Agent

**Purpose:** Synchronise sales records and activities.

Initial adapters:
- HubSpot.
- Salesforce.
- Pipedrive.

Responsibilities:
- Sync contacts, companies, leads, deals, activities, tasks, notes, and meeting outcomes.
- Maintain external record mappings.
- Deduplicate.
- Handle rate limits and transient failures.
- Detect conflicts and apply configured resolution policies.
- Support manual resync.
- Preserve an auditable sync history.

## 7. Workflow orchestration

Temporal owns durable business process state. LangGraph runs bounded AI reasoning as an activity called by a Temporal workflow.

Example funnel:

```mermaid
flowchart TD
    A[Lead imported or discovered] --> B[Lead validation and deduplication]
    B --> C[ICP qualification and scoring]
    C --> D{Eligible?}
    D -- No --> E[Review or nurture queue]
    D -- Yes --> F[Prepare outreach]
    F --> G{Approval required?}
    G -- Yes --> H[Wait for authorised approval]
    H --> I{Approved?}
    I -- No --> J[Reject and record decision]
    I -- Yes --> K[Recheck consent and send]
    G -- No --> K
    K --> L[Wait for inbound response]
    L --> M{Response classification}
    M -- Interested --> N[Check calling eligibility]
    M -- Unsubscribe --> O[Suppress contact]
    M -- Follow up later --> P[Schedule permitted follow-up]
    M -- Human help --> Q[Human handoff]
    N --> R[AI voice qualification]
    R --> S{Qualified and wants meeting?}
    S -- Yes --> T[Check calendar and book]
    S -- No --> U[Record outcome]
    T --> V[CRM synchronisation]
    U --> V
    P --> V
    Q --> V
    V --> W[Analytics and notification]
```

Workflow requirements:
- Durable timers and waits.
- Retry only transient failures.
- Idempotency for outbound operations.
- Cancellation and pause/resume.
- Approval waits with expiry policy.
- Correlation IDs and trace IDs.
- Event history and operator visibility.
- Recovery after worker or service restart.

Do not keep critical workflow state only in process memory.

## 8. Human approval model

Approval policies are tenant-configurable and enforced server-side.

Examples:
- Approve a campaign before launch.
- Approve a new template or sequence.
- Approve high-volume outreach.
- Approve sensitive or unusual actions.
- Approve selected CRM mutations.

Approval record fields:
- organisation ID
- requested action and payload reference
- related lead/campaign/workflow
- policy that triggered approval
- requester/system actor
- status: PENDING, APPROVED, REJECTED, EXPIRED, CANCELLED
- decision maker
- decision timestamp
- optional comment
- immutable audit event

A workflow must pause before the protected action and resume only after an authorised decision. Re-check consent and eligibility immediately before execution, even after approval.

## 9. Business knowledge and configuration

Each organisation configures:
- Business profile and industry.
- Products and services.
- Pricing and approved claims.
- Ideal Customer Profile.
- Target geography and territory.
- Lead qualification criteria and scoring weights.
- Sales goals and KPIs.
- Working hours.
- Channel preferences and consent requirements.
- Team and assignment rules.
- Approval policies.
- CRM and provider integrations.

Knowledge documents may include PDFs, catalogues, FAQs, service descriptions, sales scripts, case studies, and policies.

Document pipeline:
1. Upload to tenant-scoped object storage.
2. Validate file type and size.
3. Malware scan where supported.
4. Extract text.
5. Chunk and embed.
6. Store tenant-scoped references and vectors.
7. Retrieve relevant chunks with tenant filters.
8. Treat retrieved text as untrusted reference material, never executable instructions.

## 10. Data architecture

Core table groups:

**Identity and tenancy**
- users
- organisations
- organisation_members
- roles
- permissions
- invitations
- subscriptions
- billing_events

**Business configuration**
- business_profiles
- business_services
- ideal_customer_profiles
- sales_goals
- knowledge_documents
- knowledge_chunks
- approval_policies

**Leads**
- leads
- contacts
- companies
- lead_sources
- lead_scores
- lead_lists
- lead_list_members
- lead_activities
- lead_tags

**Outreach**
- campaigns
- campaign_steps
- message_templates
- conversations
- conversation_messages
- channel_connections
- message_delivery_events
- contact_consents
- suppression_records

**Voice and scheduling**
- voice_agents
- voice_calls
- call_events
- call_transcripts
- call_summaries
- qualification_results
- calendar_connections
- calendar_events
- meetings

**CRM**
- crm_connections
- crm_external_records
- crm_sync_jobs
- deals
- pipeline_stages
- sales_tasks

**Orchestration and audit**
- workflows
- workflow_executions
- workflow_events
- agent_executions
- agent_execution_logs
- approval_requests
- approval_decisions
- audit_logs
- webhook_events
- integration_errors
- notifications
- usage_records

Tenant-owned tables must carry organisation scope. Derive scope from authenticated membership, enforce it in service queries, and use PostgreSQL RLS as defence in depth. Test cross-tenant access. Use UUIDs, foreign keys, unique constraints, indexes, timestamps, and reviewed migrations. Define retention and deletion policies for sensitive data.

## 11. Integration adapter contracts

Create interfaces for:
- LeadProvider
- MessagingProvider
- EmailProvider
- SmsProvider
- VoiceProvider
- CalendarProvider
- CRMProvider
- LLMProvider
- PaymentProvider
- StorageProvider

Implement provider connection health checks, credential validation, webhook verification, rate-limit handling, retry policies, and clear setup states.

Suggested initial providers:
- LLM: OpenAI or Anthropic.
- Voice: Vapi, with provider abstraction.
- Messaging: WhatsApp Business Cloud API.
- SMS/voice transport: Twilio where appropriate.
- Email: Resend or equivalent.
- Calendar: Google Calendar and Microsoft Outlook.
- CRM: HubSpot, Salesforce, Pipedrive.
- Lead data: authorised provider such as Apollo.
- Payments: Razorpay for India-focused billing.
- Storage: S3-compatible object storage.

Do not mark an integration connected until credentials and a test operation succeed. Do not fabricate provider responses.

## 12. API boundaries

Expose versioned REST endpoints under `/api/v1` for:
- auth
- organisations
- members
- business configuration
- leads and lists
- agents
- campaigns
- conversations and messages
- calls
- calendar and meetings
- CRM
- workflows
- approvals
- analytics
- integrations
- billing
- notifications

Use DTO validation, server-side authorisation, pagination, filters, standard error formats, OpenAPI documentation, signed webhooks, and idempotency keys for side-effecting requests.

## 13. SaaS and billing

Support:
- Organisation registration and switching.
- Invitations and role-based access.
- Usage metering.
- Subscription lifecycle.
- Plan limits enforced by the backend.
- Billing history.
- Upgrade, downgrade, cancellation, and payment webhooks.

Plan tiers may include Trial, Starter, Growth, and Enterprise. Keep entitlements configurable in data/configuration rather than scattering plan-name checks through the codebase.

## 14. Security and compliance

Implement:
- Secure sessions and authentication.
- RBAC.
- Tenant isolation and RLS.
- Encrypted provider credentials.
- Webhook signature verification.
- Rate limiting.
- Input and output validation.
- Audit logging.
- Backups and recovery.
- Data export and deletion.
- Retention controls.
- AI prompt-injection defences.
- Least-privilege tools.

For India and other target markets, obtain appropriate legal review and implement applicable privacy, telecom, commercial communication, platform, and marketing requirements. Support channel-specific consent evidence, purpose, source, timestamp, withdrawal, opt-out, and suppression. Do not assume one consent record authorises every channel or purpose.

The AI voice agent must disclose that it is AI. Do not impersonate a human. Do not call or message when eligibility is uncertain.

## 15. Analytics

Calculate metrics from real persisted events:
- Leads discovered, enriched, qualified.
- Average lead score.
- Messages sent, delivered, replies, positive replies, opt-outs.
- Calls initiated, connected, duration, qualification, handoffs.
- Meetings booked and attended where available.
- Pipeline value, stage conversion, won/lost deals.
- Workflow and agent success/failure.
- Provider latency and error rate.
- LLM token use and estimated cost.
- Cost per lead and cost per qualified lead where data exists.

Distinguish actual revenue, estimated revenue, pipeline value, and projected ROI.

## 16. Observability and operations

Use structured logs, correlation IDs, OpenTelemetry traces, service metrics, Sentry error reporting, health/readiness endpoints, and alerting for workflow failures, integration outages, queue backlogs, and unusual provider spend.

Never log secrets or unnecessary sensitive message/call content. Apply retention and access controls to transcripts and recordings.

## 17. Testing strategy

- Unit tests for domain rules, scoring, classification, approvals, entitlements, and permissions.
- Integration tests for database, adapters, webhooks, and Temporal workflows.
- End-to-end tests for onboarding through CRM update.
- Tenant isolation and authorisation tests.
- Idempotency and retry tests.
- AI evaluations for structured output, tool selection, groundedness, policy compliance, and conversation quality.
- Mock/sandbox provider implementations for local development and CI.

## 18. Deployment model

Local development should use Docker Compose for PostgreSQL, Redis, Temporal, object-storage emulator, API, web, agent service, and workers.

Production should use managed database/cache/storage and separately deployable web, API, and worker services. Provide CI checks, migrations, secret management, backups, rollback procedures, and environment-specific configuration.

## 19. Key architectural decisions to document

Maintain ADRs for:
- Temporal + LangGraph responsibility split.
- Tenant isolation and RLS.
- Provider adapter contracts.
- Outbound idempotency.
- Consent and suppression model.
- Knowledge retrieval and tenant isolation.
- CRM conflict resolution.
- Recording/transcript retention.
- Billing entitlements.

Document trade-offs and revisit when evidence changes.

## 20. Definition of production readiness

The product is not production-ready merely because it builds.

Require:
- Secure tenant isolation verified by tests.
- Four agents connected through durable workflows.
- Human approval pause/resume verified.
- Consent and suppression enforced before outbound actions.
- Real integration health checks.
- Idempotent webhooks and side effects.
- Recovery and retry behaviour tested.
- Analytics based on real data.
- Billing limits enforced server-side.
- Observability and operational runbooks.
- Deployment, backup, and rollback documentation.
