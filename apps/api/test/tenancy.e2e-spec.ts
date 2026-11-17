import request from "supertest";
import { type INestApplication } from "@nestjs/common";
import { withTenant } from "@platform/db";
import {
  API,
  type TestSession,
  bootstrap,
  cookieHeader,
  orgScoped,
  register,
  uniqueEmail,
  uniqueOrgName,
} from "./helpers";
import { TenantPrismaService } from "../src/prisma/prisma.service";

/**
 * Cross-tenant isolation tests (AGENTS.md: "test cross-tenant access explicitly").
 * Covers both the service layer (membership guard) and the database layer (RLS).
 */
describe("Tenant isolation (e2e)", () => {
  let app: INestApplication;
  let tenantDb: TenantPrismaService;
  let ownerA: TestSession;
  let ownerB: TestSession;

  beforeAll(async () => {
    ({ app } = await bootstrap());
    tenantDb = app.get(TenantPrismaService);
    ownerA = await register(app, { organisationName: uniqueOrgName() });
    ownerB = await register(app, { organisationName: uniqueOrgName() });
  });

  afterAll(async () => {
    await app.close();
  });

  const orgA = () => ownerA.memberships[0]!.organisationId;
  const orgB = () => ownerB.memberships[0]!.organisationId;

  it("member of org B cannot read org A data via the API", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/audit-logs`)
      .set({ Cookie: cookieHeader(ownerB.cookies), "x-organisation-id": orgA() });
    expect(res.status).toBe(403);
  });

  it("requests without an organisation header are rejected on org-scoped routes", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/audit-logs`)
      .set("Cookie", cookieHeader(ownerA.cookies));
    expect(res.status).toBe(403);
  });

  it("malformed organisation ids are rejected", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/audit-logs`)
      .set({ Cookie: cookieHeader(ownerA.cookies), "x-organisation-id": "; DROP TABLE users; --" });
    expect(res.status).toBe(403);
  });

  it("RLS: tenant queries without an organisation context return zero rows", async () => {
    const count = await tenantDb.$transaction(async (tx) => {
      // No set_config: GUC unset → policy filters everything (fail-closed).
      return tx.auditLog.count();
    });
    expect(count).toBe(0);
  });

  it("RLS: tenant queries scoped to org A never see org B rows", async () => {
    const countB = await withTenant(tenantDb, orgB(), (tx) => tx.auditLog.count());
    expect(countB).toBeGreaterThan(0); // org B has its own audit entries

    // Point org B's session at org A's data: RLS must still filter it out
    // even if a buggy query forgot its WHERE clause.
    const leaked = await withTenant(tenantDb, orgB(), (tx) =>
      tx.auditLog.findMany({ where: { organisationId: orgA() } }),
    );
    expect(leaked).toHaveLength(0);
  });

  it("RLS: tenant client cannot write rows for a foreign organisation", async () => {
    await expect(
      withTenant(tenantDb, orgB(), (tx) =>
        tx.auditLog.create({
          data: {
            organisationId: orgA(),
            actorType: "SYSTEM",
            action: "rls.violation.attempt",
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it("RLS: org-scoped reads work for the owning organisation", async () => {
    const rows = await withTenant(tenantDb, orgA(), (tx) =>
      tx.auditLog.findMany({ where: { organisationId: orgA() } }),
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.organisationId === orgA())).toBe(true);
  });

  it("org creation writes an audit entry visible in the owner's audit history", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/audit-logs`)
      .set(orgScoped(ownerA).header);
    expect(res.status).toBe(200);
    const actions = res.body.data.items.map((i: { action: string }) => i.action);
    expect(actions).toContain("members.owner_assigned");
  });

  it("pagination is applied to audit logs", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/audit-logs`)
      .query({ page: 1, pageSize: 1 })
      .set(orgScoped(ownerA).header);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.pageCount).toBeGreaterThanOrEqual(1);
  });

  it("unknown email invitation flow cannot add a user to a foreign org by guessing", async () => {
    // B tries to accept an invitation for org A they were never issued.
    const res = await request(app.getHttpServer())
      .post(`${API}/organisations/invitations/accept`)
      .set({ Cookie: cookieHeader(ownerB.cookies) })
      .send({ token: "a".repeat(43) });
    expect(res.status).toBe(400);
  });

  it("users cannot enumerate organisation ids by requesting a foreign summary", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current`)
      .set({ Cookie: cookieHeader(ownerB.cookies), "x-organisation-id": orgA() });
    expect(res.status).toBe(403);
  });

  it("uniqueEmail helper produces distinct addresses", () => {
    expect(uniqueEmail()).not.toBe(uniqueEmail());
  });
});
