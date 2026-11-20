import request from "supertest";
import { type INestApplication } from "@nestjs/common";
import { API, bootstrap, cookieHeader, orgScoped, register, uniqueOrgName, type TestSession } from "./helpers";

/**
 * Query-string values arrive as strings. Every paginated DTO must coerce them
 * with @Type(() => Number) or class-validator rejects `?page=1` with a 400.
 */
describe("Query-string pagination (e2e)", () => {
  let app: INestApplication;
  let owner: TestSession;
  let orgId: string;

  beforeAll(async () => {
    ({ app } = await bootstrap());
    owner = await register(app, { organisationName: uniqueOrgName() });
    orgId = owner.memberships[0]!.organisationId;
    await request(app.getHttpServer())
      .post(`${API}/business/onboarding/complete`)
      .set(orgScoped(owner, orgId).header);
  });

  afterAll(async () => {
    await app.close();
  });

  const endpoints = [
    "/leads",
    "/calls",
    "/workflows",
    "/approvals",
    "/conversations",
    "/crm/sync-jobs",
    "/organisations/current/audit-logs",
  ];

  it.each(endpoints)("accepts page/pageSize on %s", async (path) => {
    const res = await request(app.getHttpServer())
      .get(`${API}${path}?page=1&pageSize=5`)
      .set("Cookie", cookieHeader(owner.cookies))
      .set("x-organisation-id", orgId);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });

  it.each(["/deals?status=OPEN", "/tasks?status=OPEN"])(
    "accepts the non-paginated filter shape on %s",
    async (path) => {
      const res = await request(app.getHttpServer())
        .get(`${API}${path}`)
        .set(orgScoped(owner, orgId).header);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    },
  );

  it("rejects a non-numeric page instead of coercing it to NaN", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/leads?page=abc&pageSize=5`)
      .set(orgScoped(owner, orgId).header);
    expect(res.status).toBe(400);
  });
});
