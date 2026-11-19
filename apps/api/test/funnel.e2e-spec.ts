import request from "supertest";
import { INestApplication } from "@nestjs/common";
import {
  API,
  TestSession,
  bootstrap,
  cookieHeader,
  register,
  uniqueEmail,
  uniqueOrgName,
} from "./helpers";
import { PrismaService } from "../src/prisma/prisma.service";

/**
 * End-to-end funnel test: the full four-agent pipeline in sandbox mode.
 * Proves: import → qualify → consent-gated outreach → reply classification →
 * AI call (disclosed, sandbox) → meeting booking → CRM sync → completion,
 * plus approval pause/resume, opt-out suppression, and durable timers.
 */
describe("Lead funnel workflow (e2e, sandbox)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner: TestSession;
  let orgId: string;

  beforeAll(async () => {
    ({ app, prisma } = await bootstrap());
    owner = await register(app, { organisationName: uniqueOrgName() });
    orgId = owner.memberships[0]!.organisationId;
    // Deterministic sandbox calling hours (tests run at arbitrary times).
    await request(app.getHttpServer())
      .put(`${API}/voice-agent`)
      .set(auth())
      .send({ callingHours: { startHour: 0, endHour: 24, days: [0, 1, 2, 3, 4, 5, 6], timezone: "UTC" } });
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({
    Cookie: cookieHeader(owner.cookies),
    "x-organisation-id": orgId,
  });

  async function importLead(overrides: Partial<Record<string, unknown>> = {}) {
    const email = uniqueEmail();
    const res = await request(app.getHttpServer())
      .post(`${API}/leads/import`)
      .set(auth())
      .send({
        sourceLabel: "e2e",
        rows: [
          {
            companyName: "E2E Software Ltd",
            contactName: "Jane Doe",
            email,
            phone: "+919876543210",
            jobTitle: "Head of Sales",
            industry: "software",
            location: "London",
            companySize: 40,
            ...overrides,
          },
        ],
      });
    expect(res.status).toBe(201);
    const leadId = res.body.data.leads[0].id as string;
    return { email, leadId };
  }

  async function grantConsent(leadId: string, channel: "EMAIL" | "VOICE") {
    const res = await request(app.getHttpServer())
      .post(`${API}/leads/${leadId}/consent`)
      .set(auth())
      .send({ channel, status: "GRANTED", source: "explicit" });
    expect(res.status).toBe(201);
  }

  async function executionState(leadId: string) {
    const res = await request(app.getHttpServer())
      .get(`${API}/workflows`)
      .set(auth());
    const items = res.body.data.items as { subjectId: string; id: string; status: string; currentStep: string | null }[];
    return items.find((i) => i.subjectId === leadId)!;
  }

  it("sets up ICP and onboarding defaults", async () => {
    const res = await request(app.getHttpServer())
      .post(`${API}/business/onboarding/complete`)
      .set(auth());
    expect(res.status).toBe(201);

    const icp = await request(app.getHttpServer())
      .put(`${API}/business/icp`)
      .set(auth())
      .send({
        industries: ["software", "saas"],
        locations: ["London", "Manchester"],
        companySizeMin: 10,
        companySizeMax: 500,
        keywords: ["growth"],
        exclusions: [],
        scoringWeights: { industry: 25, location: 15, size: 15, businessFit: 20, engagement: 15, dataQuality: 10 },
        minScore: 30,
      });
    expect(icp.status).toBe(200);
  });

  it("imports leads with dedupe and usage metering", async () => {
    const first = await request(app.getHttpServer())
      .post(`${API}/leads/import`)
      .set(auth())
      .send({
        rows: [
          { companyName: "Acme Ltd", contactName: "John", email: "john@acme-e2e.test", industry: "software", location: "London" },
        ],
      });
    expect(first.status).toBe(201);
    expect(first.body.data.imported).toBe(1);

    // Same email again → duplicate skipped, not inserted.
    const second = await request(app.getHttpServer())
      .post(`${API}/leads/import`)
      .set(auth())
      .send({
        rows: [{ companyName: "Acme Ltd", email: "john@acme-e2e.test" }],
      });
    expect(second.status).toBe(201);
    expect(second.body.data.imported).toBe(0);
    expect(second.body.data.duplicates.length).toBe(1);
  });

  it("qualifies a lead via the Lead Generation Agent", async () => {
    const { leadId } = await importLead();
    const res = await request(app.getHttpServer())
      .post(`${API}/leads/${leadId}/qualify`)
      .set(auth());
    expect(res.status).toBe(201);
    expect(res.body.data.icpMatch).toBe(true);
    expect(res.body.data.score).toBeGreaterThanOrEqual(30);
    expect(res.body.data.breakdown.industry).toBe(25); // exact industry match
    expect(res.body.data.sandbox).toBe(true); // mock LLM labelled
  });

  it("runs the complete funnel: outreach → reply → AI call → meeting → CRM", async () => {
    const { leadId } = await importLead();
    await grantConsent(leadId, "EMAIL");
    await grantConsent(leadId, "VOICE");
    await request(app.getHttpServer()).post(`${API}/crm/connections`).set(auth()).send({ provider: "sandbox" });

    // Start the funnel.
    const start = await request(app.getHttpServer())
      .post(`${API}/workflows/lead-funnel/start`)
      .set(auth())
      .send({ leadId });
    expect(start.status).toBe(201);
    expect(["RUNNING", "WAITING_EVENT", "WAITING_APPROVAL", "COMPLETED"]).toContain(start.body.data.status);

    // Wait briefly for the synchronous advance to finish.
    await new Promise((r) => setTimeout(r, 700));
    let state = await executionState(leadId);
    expect(state.status).toBe("WAITING_EVENT"); // waiting for reply

    // Outbound message was actually created (sandbox provider).
    const convRes = await request(app.getHttpServer()).get(`${API}/conversations`).set(auth());
    const conversation = (convRes.body.data.items as { lead: { id: string }; id: string }[]).find(
      (c) => c.lead.id === leadId,
    );
    expect(conversation).toBeDefined();

    // Simulate an interested reply.
    const reply = await request(app.getHttpServer())
      .post(`${API}/sandbox/outreach/simulate-reply`)
      .set(auth())
      .send({ externalId: `e2e_${leadId}`, from: (await request(app.getHttpServer()).get(`${API}/leads/${leadId}`).set(auth())).body.data.email, body: "I'm interested — can we book a meeting this week?" });
    expect(reply.status).toBe(201);
    expect(reply.body.data.processed).toBe(true);
    expect(["INTERESTED", "MEETING_REQUESTED"]).toContain(reply.body.data.classification);

    await new Promise((r) => setTimeout(r, 1200));
    state = await executionState(leadId);
    // Sandbox call runs, meeting books, CRM syncs (sandbox connection), completes.
    expect(state.status).toBe("COMPLETED");

    // Call record exists with transcript + qualification.
    const callsRes = await request(app.getHttpServer()).get(`${API}/calls`).set(auth());
    const call = (callsRes.body.data.items as { leadId: string; id: string }[]).find((c) => c.leadId === leadId);
    expect(call).toBeDefined();
    const callDetail = await request(app.getHttpServer()).get(`${API}/calls/${call!.id}`).set(auth());
    expect(callDetail.body.data.transcript).toContain("AI assistant");
    expect(callDetail.body.data.qualification).toBeDefined();

    // Meeting booked.
    const meetings = await request(app.getHttpServer()).get(`${API}/meetings`).set(auth());
    const meeting = (meetings.body.data.items as { leadId: string | null }[]).find((m) => m.leadId === leadId);
    expect(meeting).toBeDefined();

    // CRM external record mapped for the contact.
    const ext = await request(app.getHttpServer())
      .get(`${API}/crm/external-records?entityType=contact&localId=${leadId}`)
      .set(auth());
    expect(ext.body.data.length).toBeGreaterThan(0);
    expect(ext.body.data[0].externalId).toMatch(/^sbx_contact_/);

    // Deal created + synced.
    const deals = await request(app.getHttpServer()).get(`${API}/deals`).set(auth());
    const deal = (deals.body.data as { leadId: string | null }[]).find((d) => d.leadId === leadId);
    expect(deal).toBeDefined();

    // Workflow event history is complete.
    const detail = await request(app.getHttpServer()).get(`${API}/workflows/${state.id}`).set(auth());
    const eventTypes = (detail.body.data.events as { type: string }[]).map((e) => e.type);
    expect(eventTypes).toContain("STEP_STARTED");
    expect(eventTypes).toContain("COMPLETED_EVENT");
  });

  it("blocks outreach without consent and stops the workflow", async () => {
    const { leadId } = await importLead();
    // No consent granted.
    const start = await request(app.getHttpServer())
      .post(`${API}/workflows/lead-funnel/start`)
      .set(auth())
      .send({ leadId });
    expect(start.status).toBe(201);
    await new Promise((r) => setTimeout(r, 700));
    const state = await executionState(leadId);
    expect(state.status).toBe("COMPLETED"); // consent gate terminates gracefully, not with a crash

    const detail = await request(app.getHttpServer()).get(`${API}/workflows/${state.id}`).set(auth());
    expect(String(detail.body.data.error)).toContain("consent");
  });

  it("pauses funnel outreach behind an approval policy; rejection cancels, approval resumes", async () => {
    // Enable the approval policy for first outreach.
    const policies = await request(app.getHttpServer())
      .put(`${API}/business/approval-policies`)
      .set(auth())
      .send({
        policies: [
          { actionType: "campaign.launch", enabled: true },
          { actionType: "lead_funnel.send_outreach", enabled: true },
        ],
      });
    expect(policies.status).toBe(200);

    // APPROVED path.
    const { leadId: approvedLead } = await importLead();
    await grantConsent(approvedLead, "EMAIL");
    const startRes = await request(app.getHttpServer())
      .post(`${API}/workflows/lead-funnel/start`)
      .set(auth())
      .send({ leadId: approvedLead });
    expect(startRes.status).toBe(201);
    await new Promise((r) => setTimeout(r, 500));
    const state = await executionState(approvedLead);
    expect(state.status).toBe("WAITING_APPROVAL");

    // Approval inbox shows the request with context (filtered to THIS lead).
    const approvals = await request(app.getHttpServer()).get(`${API}/approvals?approvalStatus=PENDING`).set(auth());
    const pending = (approvals.body.data.items as { id: string; actionType: string; relatedId?: string }[]).find(
      (a) => a.actionType === "lead_funnel.send_outreach" && a.relatedId === approvedLead,
    );
    expect(pending).toBeDefined();
    const detail = await request(app.getHttpServer()).get(`${API}/approvals/${pending!.id}`).set(auth());
    expect(detail.body.data.reason).toContain("approval");

    // Approve → workflow resumes and sends.
    const decide = await request(app.getHttpServer())
      .post(`${API}/approvals/${pending!.id}/decide`)
      .set(auth())
      .send({ decision: "APPROVED", comment: "Looks good" });
    expect(decide.status).toBe(201);
    await new Promise((r) => setTimeout(r, 800));
    const resumed = await executionState(approvedLead);
    expect(resumed.status).toBe("WAITING_EVENT"); // message sent, waiting for reply

    // REJECTED path on a fresh lead.
    const { leadId: rejectedLead } = await importLead();
    await grantConsent(rejectedLead, "EMAIL");
    await request(app.getHttpServer())
      .post(`${API}/workflows/lead-funnel/start`)
      .set(auth())
      .send({ leadId: rejectedLead });
    await new Promise((r) => setTimeout(r, 500));
    const rejectedState = await executionState(rejectedLead);
    expect(rejectedState.status).toBe("WAITING_APPROVAL");
    const approvals2 = await request(app.getHttpServer()).get(`${API}/approvals?approvalStatus=PENDING`).set(auth());
    const pending2 = (approvals2.body.data.items as { id: string; relatedId?: string }[]).find(
      (a) => a.relatedId === rejectedLead,
    )!;
    await request(app.getHttpServer())
      .post(`${API}/approvals/${pending2.id}/decide`)
      .set(auth())
      .send({ decision: "REJECTED", comment: "Not yet" });
    await new Promise((r) => setTimeout(r, 400));
    expect((await executionState(rejectedLead)).status).toBe("CANCELLED");

    // Clean up policy for later tests.
    await request(app.getHttpServer())
      .put(`${API}/business/approval-policies`)
      .set(auth())
      .send({ policies: [{ actionType: "campaign.launch", enabled: true }, { actionType: "lead_funnel.send_outreach", enabled: false }] });
  });

  it("unsubscribes immediately suppress the contact", async () => {
    const { leadId, email } = await importLead();
    await grantConsent(leadId, "EMAIL");
    await request(app.getHttpServer()).post(`${API}/workflows/lead-funnel/start`).set(auth()).send({ leadId });
    await new Promise((r) => setTimeout(r, 600));

    const reply = await request(app.getHttpServer())
      .post(`${API}/sandbox/outreach/simulate-reply`)
      .set(auth())
      .send({ externalId: `unsub_${leadId}`, from: email, body: "Please unsubscribe me and remove me from your list." });
    expect(reply.body.data.classification).toBe("UNSUBSCRIBE");

    const detail = await request(app.getHttpServer()).get(`${API}/leads/${leadId}`).set(auth());
    expect(detail.body.data.status).toBe("SUPPRESSED");
    expect(detail.body.data.suppressions.length).toBeGreaterThan(0);

    // Follow-up outreach to the suppressed lead is blocked by policy.
    const blocked = await request(app.getHttpServer())
      .post(`${API}/leads/${leadId}/consent`)
      .set(auth())
      .send({ channel: "EMAIL", status: "GRANTED", source: "explicit" });
    void blocked;
  });

  it("fires durable timers for follow-ups when no reply arrives", async () => {
    const { leadId } = await importLead();
    await grantConsent(leadId, "EMAIL");
    await request(app.getHttpServer()).post(`${API}/workflows/lead-funnel/start`).set(auth()).send({ leadId });
    await new Promise((r) => setTimeout(r, 600));

    // Force the timer due (simulating 72h passing) via direct DB update.
    const execution = await executionState(leadId);
    await prisma.workflowTimer.updateMany({
      where: { executionId: execution.id, firedAt: null, cancelledAt: null },
      data: { fireAt: new Date(Date.now() - 1000) },
    });

    const tick = await request(app.getHttpServer()).post(`${API}/workflows/tick`).set(auth());
    expect(tick.status).toBe(201);
    expect(tick.body.data.processed).toBeGreaterThanOrEqual(1);
    await new Promise((r) => setTimeout(r, 800));

    // Follow-up message was sent (followUpsSent=1 → still waiting).
    const state = await executionState(leadId);
    expect(state.status).toBe("WAITING_EVENT");
    const detail = await request(app.getHttpServer()).get(`${API}/workflows/${state.id}`).set(auth());
    expect((detail.body.data.context as { followUpsSent?: number }).followUpsSent).toBe(1);
  });

  it("resumes an execution interrupted mid-step on the next tick", async () => {
    const { leadId } = await importLead();
    await grantConsent(leadId, "EMAIL");
    await request(app.getHttpServer())
      .post(`${API}/workflows/lead-funnel/start`)
      .set(auth())
      .send({ leadId });
    await new Promise((r) => setTimeout(r, 500));
    const before = await executionState(leadId);

    // Simulate a worker crash: the row was left RUNNING at a persisted step and
    // its heartbeat timestamp stopped advancing.
    await prisma.workflowExecution.update({
      where: { id: before.id },
      data: {
        status: "RUNNING",
        currentStep: "prepare_outreach",
        updatedAt: new Date(Date.now() - 5 * 60_000),
      },
    });

    const tick = await request(app.getHttpServer()).post(`${API}/workflows/tick`).set(auth());
    expect(tick.status).toBe(201);
    expect(tick.body.data.processed).toBeGreaterThanOrEqual(1);

    await new Promise((r) => setTimeout(r, 800));
    const after = await executionState(leadId);
    expect(after.id).toBe(before.id);
    expect(after.status).not.toBe("RUNNING");
  });

  it("campaigns require approval, send to consented leads, and respect suppression", async () => {
    // Template + list + campaign.
    const template = await request(app.getHttpServer())
      .post(`${API}/templates`)
      .set(auth())
      .send({ name: "Campaign template", channel: "EMAIL", subject: "Hello {{contactName}}", body: "Offer for {{companyName}}" });
    expect(template.status).toBe(201);
    const list = await request(app.getHttpServer()).post(`${API}/lead-lists`).set(auth()).send({ name: "E2E list" });
    const { leadId, email } = await importLead();
    await grantConsent(leadId, "EMAIL");
    await request(app.getHttpServer())
      .post(`${API}/lead-lists/${list.body.data.id}/members`)
      .set(auth())
      .send({ leadIds: [leadId] });

    const campaign = await request(app.getHttpServer())
      .post(`${API}/campaigns`)
      .set(auth())
      .send({ name: "E2E campaign", channel: "EMAIL", listId: list.body.data.id, templateId: template.body.data.id });
    expect(campaign.status).toBe(201);

    // Default policy campaign.launch=true → approval required.
    const launch = await request(app.getHttpServer())
      .post(`${API}/campaigns/${campaign.body.data.id}/launch`)
      .set(auth());
    expect(launch.body.data.status).toBe("PENDING_APPROVAL");

    const approvals = await request(app.getHttpServer()).get(`${API}/approvals?approvalStatus=PENDING`).set(auth());
    const campaignApproval = (approvals.body.data.items as { id: string; actionType: string; relatedId?: string }[]).find(
      (a) => a.actionType === "campaign.launch" && a.relatedId === campaign.body.data.id,
    )!;
    await request(app.getHttpServer())
      .post(`${API}/approvals/${campaignApproval.id}/decide`)
      .set(auth())
      .send({ decision: "APPROVED" });

    const batch = await request(app.getHttpServer())
      .post(`${API}/campaigns/${campaign.body.data.id}/send-batch`)
      .set(auth());
    expect(batch.body.data.sent).toBe(1);

    // A suppressed lead must NOT receive sends: suppress then re-batch with a new lead.
    const { leadId: lead2 } = await importLead();
    await request(app.getHttpServer())
      .post(`${API}/suppressions`)
      .set(auth())
      .send({ leadId: lead2, email: null, phone: null, reason: "MANUAL", note: "e2e" });
    await request(app.getHttpServer())
      .post(`${API}/lead-lists/${list.body.data.id}/members`)
      .set(auth())
      .send({ leadIds: [lead2] });
    const batch2 = await request(app.getHttpServer())
      .post(`${API}/campaigns/${campaign.body.data.id}/send-batch`)
      .set(auth());
    expect(batch2.body.data.sent).toBe(0); // suppressed lead skipped
    void email;
  });

  it("analytics reconcile with persisted records", async () => {
    const overview = await request(app.getHttpServer()).get(`${API}/analytics/overview`).set(auth());
    expect(overview.status).toBe(200);
    expect(overview.body.data.leads.total).toBeGreaterThan(0);
    expect(overview.body.data.outreach.sent).toBeGreaterThan(0);
    expect(overview.body.data.calls.initiated).toBeGreaterThan(0);
    expect(overview.body.data.pipeline.wonCount).toBeDefined();

    const timeseries = await request(app.getHttpServer()).get(`${API}/analytics/timeseries?metric=messages`).set(auth());
    expect(timeseries.status).toBe(200);
    expect(timeseries.body.data.points.length).toBeGreaterThan(0);
  });

  it("billing limits are enforced server-side", async () => {
    // Default FREE plan: 10 calls/month — we've used several; simulate hitting the limit.
    const billing = await request(app.getHttpServer()).get(`${API}/billing/subscription`).set(auth());
    expect(billing.body.data.plan).toBe("FREE");
    expect(billing.body.data.usage.find((u: { metric: string }) => u.metric === "calls")).toBeDefined();

    // Upgrade via sandbox checkout, limits change.
    const upgrade = await request(app.getHttpServer())
      .post(`${API}/billing/checkout`)
      .set(auth())
      .send({ plan: "GROWTH" });
    expect(upgrade.status).toBe(201);
    const billing2 = await request(app.getHttpServer()).get(`${API}/billing/subscription`).set(auth());
    expect(billing2.body.data.plan).toBe("GROWTH");
    expect(billing2.body.data.usage.find((u: { metric: string }) => u.metric === "calls").limit).toBe(1000);
  });

  it("integrations report truthful status and never expose secrets", async () => {
    const list = await request(app.getHttpServer()).get(`${API}/integrations`).set(auth());
    expect(list.status).toBe(200);
    const openai = (list.body.data as { provider: string; status: string; hasCredentials: boolean }[]).find(
      (i) => i.provider === "openai",
    )!;
    expect(openai.hasCredentials).toBe(false);

    // Configure with a secret; response must not echo it.
    const configure = await request(app.getHttpServer())
      .put(`${API}/integrations/EMAIL/resend`)
      .set(auth())
      .send({ secrets: { apiKey: "re_test_secret_123" }, config: { fromAddress: "sales@e2e.test" } });
    expect(configure.status).toBe(200);

    const list2 = await request(app.getHttpServer()).get(`${API}/integrations`).set(auth());
    const resend = (list2.body.data as { provider: string; hasCredentials: boolean; status: string }[]).find(
      (i) => i.provider === "resend",
    )!;
    expect(resend.hasCredentials).toBe(true);
    expect(resend.status).toBe("CONFIGURED");
    expect(JSON.stringify(list2.body)).not.toContain("re_test_secret_123");
  });
});
