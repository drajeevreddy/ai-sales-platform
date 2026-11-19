# Threat model

Scope: the API (NestJS), web client (Next.js), agent service, PostgreSQL with
two DB roles, the integration secret vault, outbound providers, and the
deployment kit. Last reviewed 2026-11-19 against the code and e2e suite.

This is an engineering threat model, not a formal third-party assessment.
Items marked **residual** need an operator decision or external review before
production sign-off.

## Assets and trust boundaries

| Asset | Boundary | Protection |
| --- | --- | --- |
| Tenant business data (leads, conversations, calls, CRM, workflows) | Browser → API → tenant DB role | Server-side membership check on every request + PostgreSQL RLS (`app_user`, GUC `app.current_organization_id`) |
| Provider credentials | API ↔ vault ↔ provider | AES-256-GCM encryption at rest, never returned to browsers; platform role only for metadata |
| Sessions and refresh tokens | Browser cookies ↔ API | httpOnly, SameSite=Lax, refresh path-scoped, hashed at rest, generation rotation + reuse detection |
| Outbound messages/calls | API → providers | Consent/suppression re-checked at send time, idempotency keys, least-privilege adapters |
| Webhook events | Provider → API | Per-call token (OmniDimension) or HMAC-SHA256 (Razorpay), idempotent by `(org, source, external_id)` |
| Audit trail | All privileged actions | Append-only platform/org audit records with actor, timestamps, IP/UA |

Untrusted inputs: HTTP bodies/query/headers, uploaded contact data, inbound
replies, web pages used for enrichment, CRM records, and LLM output. All are
validated and treated as data, never as instructions.

## STRIDE summary

| Threat | Mitigation implemented | Evidence / residual |
| --- | --- | --- |
| **Spoofing** — stolen session or token | Argon2id passwords, rotating refresh tokens with reuse detection (all sessions revoked), MFA with single-use challenge, httpOnly cookies, Bearer for API clients | `auth.e2e-spec.ts`, `hardening.e2e-spec.ts`; **residual:** no device binding or IP anomaly detection |
| **Spoofing** — forged webhook | Razorpay HMAC verified timing-safe; OmniDimension tokenised per-call URL, org resolved from token, not payload | `omnidim.e2e-spec.ts`, `tenancy.e2e-spec.ts` |
| **Tampering** — client supplies `organisation_id` or role | Membership re-validated server-side; permissions resolved from the membership row (custom roles included); class-validator whitelisting; RLS with `WITH CHECK` | `tenancy.e2e-spec.ts`, `rbac.e2e-spec.ts`, `verify-rls.sh` |
| **Repudiation** — privileged action without trace | Audit events for org lifecycle, members, roles, approvals, sends, auth events; request id on errors + access logs | `audit_logs`, `hardening.e2e-spec.ts`; **residual:** audit log is not shipped to an immutable external store |
| **Information disclosure** — cross-tenant reads | Two DB roles, fail-closed RLS, tenant client wrapper (`withTenant`), export redacts secrets, no secret fields in API responses | `hardening.e2e-spec.ts` export test, 39-table RLS coverage |
| **Information disclosure** — secrets in logs/errors | Secrets never logged; sanitised error envelope; metrics expose no tenant labels | Code review + **residual:** log aggregation access controls are operator-owned |
| **Denial of service** — request flood / expensive routes | Per-IP throttler (configurable `RATE_LIMIT_PER_MINUTE`), auth/webhook route limits, validation limits, workflow step budget | Load test in `infrastructure/load-tests`; **residual:** no WAF/CDN rate limiting in the base deployment |
| **Elevation of privilege** — member promotes self / deletes org | OWNER-only role changes and deletion, slug confirmation, ownership-transfer guard on account erasure, 14-day grace with blocked access | `rbac.e2e-spec.ts`, `hardening.e2e-spec.ts` |
| **LLM prompt injection** — inbound text alters agent behaviour | Inbound content treated as untrusted, typed agent output schemas, tool allow-list, eval cases for instruction override | `apps/agent-service/tests/test_evaluation.py`; **residual:** no guarantee against novel jailbreaks |
| **Outbound abuse** — messages/calls to unintended recipients | Channel eligibility, suppression and consent checks immediately before each action; provider endpoints come from server configuration, not request input | `funnel.e2e-spec.ts`, adapter tests; **residual:** real provider credentials can send real messages — enforce a separate staging key and manual approval until verified |

## Abuse cases worth watching

1. **Free-tier exhaustion**: many organisations registered by one actor → DB/usage growth. Mitigations: registration throttle, plan limits server-side. Residual: no CAPTCHA or billing verification.
2. **Approval fatigue**: repeated approval requests to wear down the operator. Mitigation: one approval per workflow, audit of decisions. Residual: no anomaly alert on approval volume (covered partly by `WorkflowFailures`).
3. **Consent bypass through import**: imported rows marked consented without proof. Mitigation: import defaults to unconfirmed consent; send paths fail closed. Residual: operators can set consent manually — make that an audited action (tracked in TASKS.md).
4. **SSE as covert channel**: long-lived connections exhaust worker sockets. Mitigation: membership-verified streams, heartbeats, proxy timeouts. Residual: no per-user connection cap; add at the proxy if abuse appears.

## Decisions and residual risks

- Accepted: single-node tick worker and in-process SSE bus. Both are documented
  scale limits, not security bypasses; neither exposes cross-tenant data.
- Accepted: server-side RLS is the isolation boundary; no separate database per tenant.
- Pending external review: legal/privacy (see `legal-review-pack.md`), penetration
  test, and audit-log immutability.
