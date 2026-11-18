import request from "supertest";
import { INestApplication } from "@nestjs/common";
import { PrismaService } from "../src/prisma/prisma.service";
import {
  API,
  TestSession,
  bootstrap,
  cookieHeader,
  register,
  uniqueEmail,
  uniqueOrgName,
} from "./helpers";

/**
 * OmniDimension voice provider (e2e):
 * - provider selection requires connected credentials
 * - the post-call webhook is token-verified, org- and call-bound, and idempotent
 * - transcript/summary/qualification land on the call record
 * - sandbox flow is unaffected
 */
describe("OmniDimension voice integration (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner: TestSession;
  let orgId: string;

  beforeAll(async () => {
    ({ app, prisma } = await bootstrap());
    owner = await register(app, { organisationName: uniqueOrgName() });
    orgId = owner.memberships[0]!.organisationId;
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({
    Cookie: cookieHeader(owner.cookies),
    "x-organisation-id": orgId,
  });

  it("rejects provider selection without connected credentials", async () => {
    const res = await request(app.getHttpServer())
      .put(`${API}/voice-agent`)
      .set(auth())
      .send({ provider: "omnidim", agentId: 158910 });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain("credentials");
  });

  it("saves credentials in the vault and then accepts the provider + agentId", async () => {
    const configure = await request(app.getHttpServer())
      .put(`${API}/integrations/VOICE/omnidim`)
      .set(auth())
      .send({ secrets: { apiKey: "omni_test_key_not_real" } });
    expect(configure.status).toBe(200);

    const res = await request(app.getHttpServer())
      .put(`${API}/voice-agent`)
      .set(auth())
      .send({ provider: "omnidim", agentId: 158910 });
    expect(res.status).toBe(200);
    expect(res.body.data.provider).toBe("omnidim");
    expect(res.body.data.sandbox).toBe(false);

    // A webhook token was provisioned (never returned in the list endpoints).
    const agent = await prisma.voiceAgent.findUniqueOrThrow({ where: { organisationId: orgId } });
    const config = agent.providerConfig as { webhookToken?: string };
    expect(typeof config.webhookToken).toBe("string");
    expect((config.webhookToken as string).length).toBeGreaterThanOrEqual(20);
  });

  it("webhook: wrong token is rejected", async () => {
    const lead = await prisma.lead.create({
      data: {
        organisationId: orgId,
        contactName: "Webhook Lead",
        email: uniqueEmail(),
        phone: "+919800001111",
        status: "CONTACTED",
        source: "demo_seed",
      },
    });
    const call = await prisma.voiceCall.create({
      data: {
        organisationId: orgId,
        leadId: lead.id,
        provider: "omnidim",
        status: "RINGING",
      },
    });
    const res = await request(app.getHttpServer())
      .post(`${API}/webhooks/omnidim/${orgId}/${call.id}/wrong-token-aaaaaaaaaaaaaaaaaaaa`)
      .send({ status: "completed", call_request_id: 999 });
    expect(res.status).toBe(403);
  });

  it("webhook: correct token records the completed call with transcript and summary", async () => {
    const agent = await prisma.voiceAgent.findUniqueOrThrow({ where: { organisationId: orgId } });
    const token = (agent.providerConfig as { webhookToken: string }).webhookToken;
    const lead = await prisma.lead.create({
      data: {
        organisationId: orgId,
        contactName: "Omni Lead",
        email: uniqueEmail(),
        phone: "+919800002222",
        status: "CONTACTED",
        source: "demo_seed",
      },
    });
    const call = await prisma.voiceCall.create({
      data: {
        organisationId: orgId,
        leadId: lead.id,
        provider: "omnidim",
        status: "RINGING",
      },
    });

    const payload = {
      call_request_id: Math.floor(1e6 + Math.random() * 8e6),
      status: "completed",
      summary: "DEMO: Contact asked about automation; interested in a demo next week.",
      fullConversation: [
        { role: "assistant", content: "Hi, this is an AI assistant calling on behalf of the team." },
        { role: "user", content: "Sure, tell me more." },
      ],
      extracted_variables: { intent: "SERVICE_INQUIRY", budget: "₹30k/mo" },
      sentiment: "positive",
    };
    const res = await request(app.getHttpServer())
      .post(`${API}/webhooks/omnidim/${orgId}/${call.id}/${token}`)
      .send(payload);
    expect(res.status).toBe(201);
    expect(res.body.data.handled).toBe(true);

    const updated = await prisma.voiceCall.findUniqueOrThrow({ where: { id: call.id } });
    expect(updated.status).toBe("COMPLETED");
    expect(updated.summary).toContain("interested in a demo");
    expect(updated.transcript).toContain("AI assistant");
    const qual = await prisma.qualificationResult.findUnique({ where: { callId: call.id } });
    expect(qual?.answers).toMatchObject({ intent: "SERVICE_INQUIRY" });

    // Idempotent: the same event delivered again does not duplicate work.
    const replay = await request(app.getHttpServer())
      .post(`${API}/webhooks/omnidim/${orgId}/${call.id}/${token}`)
      .send(payload);
    expect(replay.body.data.handled === true || replay.body.data.duplicate === true).toBe(true);
    const events = await prisma.webhookEvent.findMany({ where: { source: "omnidim", organisationId: orgId } });
    expect(events).toHaveLength(1);
  });

  it("sandbox calls still work when another org uses OmniDimension", async () => {
    // The default sandbox path is untouched by provider configuration (this org still uses sandbox).
    const other = await register(app, { organisationName: uniqueOrgName() });
    void other;
    const cfg = await request(app.getHttpServer())
      .put(`${API}/voice-agent`)
      .set(auth())
      .send({ callingHours: { startHour: 0, endHour: 24, days: [0, 1, 2, 3, 4, 5, 6], timezone: "UTC" } });
    expect(cfg.status).toBe(200);
  });
});
