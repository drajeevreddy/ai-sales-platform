# API Contract — v1 (working document for parallel builds)

Base URL: `/api/v1`. Auth: httpOnly cookies (web via Next rewrites → same-origin)
or `Authorization: Bearer <accessToken>`. Org context: `X-Organisation-Id` header
(required on org-scoped routes; must be an organisation the user is a member of —
validated server-side on every request).

Response envelope: success `{ "data": ... }`; error `{ statusCode, message, code?, details? }`.
Paginated lists: `{ items, total, page, pageSize, pageCount }`.

Timestamps ISO-8601. IDs are UUIDs.

## Implemented in Phase 1 (stable)

- POST /auth/register {name, email, password, organisationName?}
- POST /auth/login {email, password}
- POST /auth/refresh, POST /auth/logout, GET /auth/me
- POST /organisations {name}; GET /organisations; GET /organisations/current
- GET /organisations/current/members; PATCH/DELETE /organisations/current/members/:memberId
- POST/GET /organisations/current/invitations; DELETE /organisations/current/invitations/:id
- POST /organisations/invitations/accept {token}
- GET /organisations/current/audit-logs?page&pageSize (permission audit:read)

## Contract for parallel builds (API implements; web consumes)

### Business / onboarding (settings:read | settings:manage)
- GET  /business → { profile, services[], icp, goals, approvalPolicies[] }
- PUT  /business/profile {industry?, website?, description?, products?, pricing?, valueProposition?, targetCustomers?, territory?, companySizeMin?, companySizeMax?, workingHours?, communicationPreferences?}
- PUT  /business/icp {industries[], locations[], companySizeMin?, companySizeMax?, keywords[], exclusions[], scoringWeights:{industry,location,size,businessFit,engagement,dataQuality} (sum=100), minScore}
- PUT  /business/goals {monthlyMeetings?, monthlyRevenue?, monthlyQualifiedLeads?}
- POST /business/services {name, description?, priceFrom?, priceTo?}; DELETE /business/services/:id
- GET/PUT /business/approval-policies [{actionType, enabled, conditions?}] (PUT replaces set)
- POST /business/knowledge {name, content} → {id, status}; GET /business/knowledge → {items}
- POST /business/onboarding/complete → {completedAt}

### Leads (leads:read | leads:write)
- POST /leads/import {rows:[{companyName, contactName?, email?, phone?, jobTitle?, industry?, location?, companySize?}], sourceLabel?} → {imported, duplicates[], leads[]}
- GET  /leads?status&q&page&pageSize&sort(score_desc|created_desc) → paginated lead cards {id, contactName, companyName, email, status, score, icpMatch, source, createdAt}
- GET  /leads/:id → lead detail {…, company, activities[], scoreBreakdown}
- POST /leads/:id/qualify → {lead, score, icpMatch, status, missingFields, recommendedAction}
- POST /leads/:id/assign {userId?}
- POST /lead-lists {name, description?}; GET /lead-lists; POST /lead-lists/:id/members {leadIds[]} → {added}
- GET  /leads/export → CSV text (Content-Type text/csv)

### Campaigns & templates (campaigns:read/write/send, approvals:decide)
- POST /templates {name, channel, subject?, body, variables?}; GET /templates; DELETE /templates/:id
- POST /campaigns {name, channel, listId, templateId, followUps?, dailyLimit?}
- GET  /campaigns → cards {id, name, channel, status, sentCount, audienceSize, replyRate}
- GET  /campaigns/:id → {…, stats:{sent, delivered, opened?, replies, positiveReplies, unsubscribes}}
- POST /campaigns/:id/launch → {status} (creates approval request when policy requires; sends when not)
- POST /campaigns/:id/pause | /resume | /cancel
- POST /campaigns/:id/send-batch → processes queued sends (also auto-run by worker)

### Conversations (conversations:read/write)
- GET  /conversations?channel&status&q → cards {id, lead:{id,contactName,companyName}, channel, status, lastMessageAt, lastMessagePreview}
- GET  /conversations/:id → {…, messages[], lead}
- POST /conversations/:id/messages {body} → manual/human response (direction OUTBOUND, sentByUserId)
- POST /conversations/:id/close; POST /conversations/:id/handoff
- POST /webhooks/email {externalId, from, subject, body} → processes reply, classifies, updates workflow (idempotent on externalId)
- POST /sandbox/outreach/simulate-reply {conversationId, text} → same as webhook, dev/demo only

### Voice calls (calls:read | calls:write)
- GET  /voice-agent → {config}; PUT /voice-agent {displayName?, qualificationScript?, callingHours?, discloseAi?}
- POST /calls {leadId} → eligibility checks → sandbox call lifecycle → {call}
- GET  /calls?status&page → cards; GET /calls/:id → {…, events[], qualification?}
- POST /calls/:id/handoff → marks human handoff, notifies team
- POST /sandbox/calls/simulate {leadId, outcome, answers?, durationSec?} → creates a completed call record with transcript+summary+qualification (dev/demo only)

### Calendar & meetings (settings:read; org:read)
- GET  /calendar/availability?from&to → {slots:[{startAt,endAt}]}
- POST /meetings {leadId?, title, startAt, endAt} → {meeting} (creates provider event in sandbox)
- GET  /meetings?from&to

### CRM (crm:read | crm:manage)
- GET  /crm/connections; POST /crm/connections {provider: "hubspot"|"salesforce"|"pipedrive"|"sandbox"}
- POST /crm/connections/:id/test → {status, lastError?}
- POST /crm/sync {entityType:"contact"|"company"|"deal", entityId} → {job}
- GET  /crm/sync-jobs?status → cards; POST /crm/sync-jobs/:id/retry
- GET  /crm/external-records?entityType&localId
- GET  /crm/pipeline-stages; POST /crm/pipeline-stages {name, position?, isWon?, isLost?}
- GET  /deals?status; POST /deals {leadId?, title, value?, currency?}; PATCH /deals/:id {stageId?, status?, value?}
- GET  /tasks?status; POST /tasks {leadId?, title, description?, dueAt?, assignedUserId?}; PATCH /tasks/:id {status}

### Workflows (org:read; manage = settings:manage)
- POST /workflows/lead-funnel/start {leadId} → {execution}
- GET  /workflows?status&page → cards {id, workflowKey, status, currentStep, subjectId, startedAt, error}
- GET  /workflows/:id → {…, events[], timers[]}
- POST /workflows/:id/pause | /resume | /cancel
- POST /workflows/tick → processes due timers (also invoked by internal worker every 30s)

### Approvals (approvals:read | approvals:decide)
- GET  /approvals?status → cards {id, actionType, reason, status, createdAt, expiresAt, payloadSummary}
- GET  /approvals/:id → {…, decisions[]}
- POST /approvals/:id/decide {decision:"APPROVED"|"REJECTED", comment?} → resumes workflow when applicable

### Agents (org:read)
- GET /agents → four cards {type, name, description, status, enabled, executions, successRate, lastExecutionAt}
- POST /agents/:type/enable | /disable (settings:manage)
- POST /agents/:type/run {leadId?} → {execution} (manual trigger; sandbox)

### Analytics (org:read)
- GET /analytics/overview?from&to →
  { leads:{total, qualified, avgScore},
    outreach:{sent, delivered, replies, positiveReplies, replyRate, unsubscribes},
    calls:{initiated, connected, avgDurationSec, meetingsBooked},
    pipeline:{openValue, wonValue, wonCount, lostCount},
    agents:{executions, successRate},
    funnel:[{stage, count}] }
- GET /analytics/timeseries?metric=leads|messages|calls&from&to → {points:[{date, value}]}
- All metrics derived from persisted records. Estimates labelled as such.

### Billing (billing:manage for mutations; org:read for reads)
- GET /billing/subscription → {plan, status, limits, usage:{metric, used, limit}[]}
- POST /billing/checkout {plan} → sandbox: activates plan immediately, returns {subscription} (labelled sandbox; Razorpay adapter pending credentials)
- POST /webhooks/razorpay → verifies signature; 503 without configured keys

### Integrations (integrations:read | integrations:manage)
- GET /integrations → cards {providerType, provider, status, lastCheckedAt, lastError, hasCredentials}
- PUT /integrations/:providerType/:provider {config?, secrets?} → secrets encrypted at rest (AES-256-GCM, CREDENTIAL_ENCRYPTION_KEY env), never returned
- POST /integrations/:providerType/:provider/test → {status, detail?}
- POST /integrations/:providerType/:provider/activate-sandbox → switches that integration to sandbox mode (explicitly labelled)

### Notifications
- GET /notifications?unread=1; POST /notifications/:id/read; POST /notifications/read-all

### Rate limits
Global 300 req/min/IP; auth endpoints 20/min; webhook endpoints 600/min.

### Idempotency
`Idempotency-Key` header honoured on POST /calls and campaign send operations
(stored on conversation_messages.idempotency_key; duplicate key → same record returned).
