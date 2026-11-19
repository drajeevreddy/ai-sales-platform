# Legal review pack (India / DPDP + TRAI)

**Status: PREPARATION ONLY — no legal review has been obtained.** This document
organises the questions and evidence a qualified lawyer must review before the
product is offered publicly. It is not legal advice, and nothing here should be
read as a compliance claim.

Prepared 2026-11-19. Owner: platform operator (assign a named counsel before launch).

## 1. Data inventory (what the platform actually stores)

| Category | Fields / source | Purpose | Tenant control |
| --- | --- | --- | --- |
| Account | name, email, Argon2id password hash, TOTP secret (encrypted), recovery-code hashes | Authentication | Self-service export/erasure; MFA self-managed |
| Organisation | name, slug, plan, membership/roles, custom roles, audit trail | Multi-tenant access control | OWNER-managed; export included |
| Business config | ICP, goals, services, knowledge documents, approval policies | Agent grounding and automation rules | Admin-managed; export included |
| Prospect data | contact details, company, scores, activities, consent records, suppression records | Lead qualification and outreach | Imported by tenant; export included |
| Communications | campaigns, messages, delivery events, conversations, reply classification | Outreach and human takeover | Export included; retention controls pending |
| Voice | call records, transcripts, qualification data, meeting records | Calling agent | Export included; recording media storage pending S3 setup |
| CRM | connections (metadata only), synced records, deals, tasks | CRM agent | Credentials encrypted; export excludes secrets |
| Billing/usage | subscriptions, usage records | Plan enforcement | Server-side; no card data stored locally |
| Telemetry | request id, method, path, status, duration, user/org id, IP | Operations and security | No message bodies or secrets logged |

## 2. Questions requiring counsel

1. **DPDP Act 2023** — Is the tenant the data fiduciary and the platform a
   processor for prospect data? Confirm the DPA/consent wording and the
   cross-border transfer position for any provider outside India.
2. **TRAI/DLT** — Which commercial communication templates and sender IDs must
   be registered before SMS/voice? Which consents are valid across channels?
3. **WhatsApp Business Policy** — Is the opt-in language and 24-hour window
   handling correct for template messages?
4. **AI disclosures** — Is the calling agent's AI identification and human
   handoff wording sufficient for the target market?
5. **Retention** — Approve the schedule below and the deletion SLA for backups.
6. **Children / sensitive data** — Confirm the platform is not offered to
   minors and that no special-category data is imported (enforce in product if
   required).
7. **Terms of service / privacy policy** — Draft and publish before signup;
   the landing page must not imply certifications or reviews that do not exist.
8. **Vendor DPAs** — Execute with hosting, email/SMS/voice, CRM and payment
   providers before routing real customer data through them.

## 3. Consent and suppression evidence (implemented controls)

- Consent records capture channel, status, source, purpose, and
  granted/withdrawn timestamps (`contact_consents`).
- Suppression records capture email/phone and reason (`suppression_records`).
- Every outbound send/call re-checks consent + suppression and fails closed;
  the funnel ends gracefully with a notification when consent is uncertain.
- **Gap to fix with counsel:** the consent-capture UI currently marks imported
  rows as unconfirmed by default; counsel should approve the proof standard
  and whether manual confirmation needs an audit event.

## 4. Retention schedule (proposed — needs approval)

| Data | Proposed retention | Trigger |
| --- | --- | --- |
| Lead/conversation/call records | 24 months from last activity | Tenant-configurable (not yet built) |
| Transcript/audio | 12 months, audio only if storage consent exists | Per-call consent |
| Audit logs | 24 months | Compliance/incident needs |
| Session & reset tokens | 30 days / 30 minutes | Automatic |
| Backups | 30 days (14 local copies + off-site) | `BACKUP_KEEP` + operator policy |
| Deleted organisations | Purged after 14-day grace | OWNER request |

## 5. Launch checklist (blockers)

- [ ] Counsel reviews items 1–8 and signs off on the privacy notice and ToS.
- [ ] TRAI/DLT registrations completed for SMS/voice templates.
- [ ] WhatsApp BSP policy review completed (if that channel is enabled).
- [ ] Vendor DPAs signed; data-transfer positions documented.
- [ ] Retention schedule approved and implemented (tenant-configurable deletion).
- [ ] DPIA completed for automated scoring/outreach.
- [ ] Terms, privacy policy and grievance contact published in the product.
- [ ] Penetration test completed and critical findings closed.

Until these are checked, all real-provider outbound communication must remain
in sandbox mode or be limited to named pilot users with explicit consent.
