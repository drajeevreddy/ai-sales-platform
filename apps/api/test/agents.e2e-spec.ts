import request from "supertest";
import { type INestApplication } from "@nestjs/common";
import { API, bootstrap, orgScoped, register, uniqueOrgName, type TestSession } from "./helpers";

describe("Agent cards (e2e)", () => {
  let app: INestApplication;
  let owner: TestSession;
  let orgId: string;

  beforeAll(async () => {
    ({ app } = await bootstrap());
    owner = await register(app, { organisationName: uniqueOrgName() });
    orgId = owner.memberships[0]!.organisationId;
  });

  afterAll(async () => {
    await app.close();
  });

  it("reports a boolean enabled flag that follows enable/disable", async () => {
    const list = async () =>
      request(app.getHttpServer()).get(`${API}/agents`).set(orgScoped(owner, orgId).header);

    const before = await list();
    expect(before.status).toBe(200);
    const cards = before.body.data as Array<{ type: string; enabled: boolean; status: string }>;
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(typeof card.enabled).toBe("boolean");
      expect(card.enabled).toBe(true);
    }

    const disabled = await request(app.getHttpServer())
      .post(`${API}/agents/OUTREACH/disable`)
      .set(orgScoped(owner, orgId).header);
    expect(disabled.status).toBe(201);

    const after = await list();
    const outreach = after.body.data.find((c: { type: string }) => c.type === "OUTREACH");
    expect(outreach.enabled).toBe(false);
    expect(outreach.status).toBe("Disabled");

    const enabled = await request(app.getHttpServer())
      .post(`${API}/agents/OUTREACH/enable`)
      .set(orgScoped(owner, orgId).header);
    expect(enabled.status).toBe(201);
    const restored = await list();
    expect(restored.body.data.find((c: { type: string }) => c.type === "OUTREACH").enabled).toBe(true);
  });
});
