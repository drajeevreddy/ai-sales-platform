# Development roadmap

Where the platform stands after the foundation delivery (see TASKS.md for the live tracker).

## Done and verified
- Multi-tenant foundation: auth, sessions, organisations, invitations, RBAC, RLS, audit trail.
- Business onboarding: profile, ICP (configurable scoring weights), goals, services, approval policies, knowledge base.
- Lead generation: import + dedupe, scoring, qualification, lists, CSV export.
- Outreach: campaigns with approval gates, templates, consent/suppression enforcement, reply classification, unified inbox, human takeover.
- Voice: eligibility gates, AI-disclosed sandbox calls, qualification results, handoff, calendar + meeting booking.
- CRM: sandbox adapter, idempotent sync with conflict policies, deals/pipeline/tasks.
- Orchestration: durable lead-funnel workflow with approval pause/resume, durable timers, reply routing, CRM completion (ADR-0006).
- Billing: plan entitlements enforced server-side, usage metering, sandbox checkout, Razorpay webhook verification (fails closed).
- Analytics: funnel metrics and time series computed from persisted records only.
- Integrations: credential vault (AES-256-GCM), truthful status, explicit sandbox activation.
- Web dashboard: all modules bound to real API data with loading/empty/error states.
- Tests: 48 automated tests (unit + e2e incl. the full funnel), RLS coverage CI check.

## Next (in order)
1. **Real provider adapters** (requires credentials, each behind its adapter + config UI):
   WhatsApp Business Cloud, Resend email, Twilio SMS/voice, Vapi voice, Google/Outlook calendar,
   HubSpot/Salesforce/Pipedrive, Apollo lead data, Razorpay live checkout.
2. **Temporal migration** of the workflow engine (ADR-0006 mapping table) once workflow shapes stabilise.
3. **MFA** (TOTP), session UI, password reset emails (requires email provider).
4. **Knowledge embeddings** (pgvector) + retrieval upgrade over the keyword fallback.
5. **WebSocket live updates** (agent/workflow status) — REST polling today.
6. **Load testing, alerting, staging deploy, backup/restore drill** (Phase 9).
7. Legal review pack: DPDP, TRAI/DLT templates, WhatsApp policy (manual, India market).
