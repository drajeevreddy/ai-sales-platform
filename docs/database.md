# Database

Single PostgreSQL (16, pgvector image for future embeddings). Prisma schema is the
source of truth: `packages/db/prisma/schema.prisma` (ADR-0003).

## Domains
- **Identity/tenancy**: users, organisations, organisation_members, invitations, sessions, audit_logs
- **Business config**: business_profiles, business_services, ideal_customer_profiles, sales_goals, approval_policies, knowledge_documents/chunks
- **Leads**: companies, leads, lead_scores, lead_lists(+members), lead_activities
- **Outreach**: channel_connections, message_templates, campaigns, conversations, conversation_messages(+delivery_events), contact_consents, suppression_records
- **Voice**: voice_agents, voice_calls(+events, qualification_results)
- **Scheduling**: calendar_connections(+events), meetings
- **CRM**: crm_connections, crm_sync_jobs, crm_external_records, pipeline_stages, deals, sales_tasks
- **Orchestration**: workflow_executions(+events, timers), agent_executions(+logs), approval_requests(+decisions)
- **SaaS/ops**: subscriptions, usage_records, notifications, integration_credentials, webhook_events, integration_errors

## Conventions
- snake_case tables/columns (`@map`), UUID PKs via `gen_random_uuid()`, timestamps + `updatedAt` on mutable rows.
- `organisation_id` on all tenant-owned tables; RLS via `packages/db/prisma/sql/rls.sql` (38 tables verified by CI script).
- Platform-managed tables (organisations, members, users, sessions, invitations) are excluded from tenant RLS and accessed only via the audited platform client (ADR-0002).

## Workflows

```bash
pnpm db:up                                  # start Postgres + Redis
pnpm db:migrate                             # create/apply migration (dev DB)
pnpm db:rls                                 # apply RLS + grants
pnpm db:test:setup                          # migrate + RLS the ai_sales_test DB
pnpm --filter @platform/db run verify-rls.sh  # CI: RLS coverage check
```

New tenant-owned tables MUST be added to `rls.sql` (grant + policy list); the verify
script fails otherwise.

## Connection roles
- `app_owner` — migrations, platform operations (auth, membership, subscriptions).
- `app_user` — tenant runtime; every query runs inside `withTenant(orgId, fn)` which sets
  `app.current_organization_id` transaction-locally. Transaction timeout 20s.
