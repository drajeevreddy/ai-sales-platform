import request from "supertest";
import { type INestApplication } from "@nestjs/common";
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

describe("RBAC enforcement (e2e)", () => {
  let app: INestApplication;
  let owner: TestSession;
  let admin: TestSession;
  let member: TestSession;
  let viewer: TestSession;
  let orgId: string;

  beforeAll(async () => {
    ({ app } = await bootstrap());
    owner = await register(app, { organisationName: uniqueOrgName() });
    orgId = owner.memberships[0]!.organisationId;

    async function invite(email: string, role: "ADMIN" | "MEMBER" | "VIEWER") {
      const inv = await request(app.getHttpServer())
        .post(`${API}/organisations/current/invitations`)
        .set(orgScoped(owner, orgId).header)
        .send({ email, role });
      expect(inv.status).toBe(201);
      const accept = await request(app.getHttpServer())
        .post(`${API}/organisations/invitations/accept`)
        .set("Cookie", cookieHeader(owner.cookies))
        .send({ token: inv.body.data.token });
      // Owner's own email differs, so accepting directly would fail email check;
      // instead register the invitee first, then invite + accept from their session.
      if (accept.status !== 200) {
        // The invited user must exist first — register them now.
        return null;
      }
      return accept;
    }

    // Create members: register users first, then invite by their email.
    admin = await register(app);
    member = await register(app);
    viewer = await register(app);

    for (const [session, role] of [
      [admin, "ADMIN"],
      [member, "MEMBER"],
      [viewer, "VIEWER"],
    ] as const) {
      const inv = await request(app.getHttpServer())
        .post(`${API}/organisations/current/invitations`)
        .set(orgScoped(owner, orgId).header)
        .send({ email: session.user.email, role });
      expect(inv.status).toBe(201);
      const acc = await request(app.getHttpServer())
        .post(`${API}/organisations/invitations/accept`)
        .set("Cookie", cookieHeader(session.cookies))
        .send({ token: inv.body.data.token });
      expect(acc.status).toBe(200);
      expect(acc.body.data.organisationId).toBe(orgId);
    }
    void invite;
  });

  afterAll(async () => {
    await app.close();
  });

  it("MEMBER cannot create invitations", async () => {
    const res = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(member, orgId).header)
      .send({ email: uniqueEmail(), role: "MEMBER" });
    expect(res.status).toBe(403);
    expect(res.body.message).toContain("invitations:manage");
  });

  it("VIEWER cannot create invitations", async () => {
    const res = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(viewer, orgId).header)
      .send({ email: uniqueEmail(), role: "MEMBER" });
    expect(res.status).toBe(403);
  });

  it("MEMBER can read members", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/members`)
      .set(orgScoped(member, orgId).header);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(4); // owner + 3 invitees
  });

  it("MEMBER cannot change member roles", async () => {
    const membersRes = await request(app.getHttpServer())
      .get(`${API}/organisations/current/members`)
      .set(orgScoped(member, orgId).header);
    const viewerMember = membersRes.body.data.find(
      (m: { user: { email: string }; role: string }) =>
        m.user.email === viewer.user.email && m.role === "VIEWER",
    );
    expect(viewerMember).toBeDefined();

    const res = await request(app.getHttpServer())
      .patch(`${API}/organisations/current/members/${viewerMember.id}`)
      .set(orgScoped(member, orgId).header)
      .send({ role: "ADMIN" });
    expect(res.status).toBe(403);
  });

  it("ADMIN can change a MEMBER's role", async () => {
    const membersRes = await request(app.getHttpServer())
      .get(`${API}/organisations/current/members`)
      .set(orgScoped(admin, orgId).header);
    const memberRow = membersRes.body.data.find(
      (m: { user: { email: string }; role: string }) =>
        m.user.email === member.user.email && m.role === "MEMBER",
    );
    const res = await request(app.getHttpServer())
      .patch(`${API}/organisations/current/members/${memberRow.id}`)
      .set(orgScoped(admin, orgId).header)
      .send({ role: "VIEWER" });
    expect(res.status).toBe(200);
  });

  it("ADMIN cannot change an OWNER's role", async () => {
    const membersRes = await request(app.getHttpServer())
      .get(`${API}/organisations/current/members`)
      .set(orgScoped(admin, orgId).header);
    const ownerRow = membersRes.body.data.find(
      (m: { role: string }) => m.role === "OWNER",
    );
    const res = await request(app.getHttpServer())
      .patch(`${API}/organisations/current/members/${ownerRow.id}`)
      .set(orgScoped(admin, orgId).header)
      .send({ role: "MEMBER" });
    expect(res.status).toBe(403);
  });

  it("cannot demote the last OWNER", async () => {
    const membersRes = await request(app.getHttpServer())
      .get(`${API}/organisations/current/members`)
      .set(orgScoped(owner, orgId).header);
    const ownerRow = membersRes.body.data.find((m: { role: string }) => m.role === "OWNER");
    const res = await request(app.getHttpServer())
      .patch(`${API}/organisations/current/members/${ownerRow.id}`)
      .set(orgScoped(owner, orgId).header)
      .send({ role: "MEMBER" });
    expect(res.status).toBe(403);
    expect(res.body.message).toContain("OWNER");
  });

  it("MEMBER cannot read audit logs (audit:read is governance-level)", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/audit-logs`)
      .set(orgScoped(member, orgId).header);
    expect(res.status).toBe(403);
  });

  it("OWNER can read audit logs and sees role changes", async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/organisations/current/audit-logs`)
      .set(orgScoped(owner, orgId).header);
    expect(res.status).toBe(200);
    const actions = res.body.data.items.map((i: { action: string }) => i.action);
    expect(actions).toContain("invitations.created");
    expect(actions).toContain("invitations.accepted");
    expect(actions).toContain("members.role_changed");
  });

  it("duplicate pending invitations are rejected", async () => {
    const email = uniqueEmail();
    const first = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(owner, orgId).header)
      .send({ email, role: "MEMBER" });
    expect(first.status).toBe(201);
    const second = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(owner, orgId).header)
      .send({ email, role: "MEMBER" });
    expect(second.status).toBe(409);
  });

  it("inviting an existing member is rejected", async () => {
    const res = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(owner, orgId).header)
      .send({ email: member.user.email, role: "MEMBER" });
    expect(res.status).toBe(409);
  });

  it("revoked invitations cannot be accepted", async () => {
    const email = uniqueEmail();
    const inv = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(owner, orgId).header)
      .send({ email, role: "MEMBER" });
    const token = inv.body.data.token;
    const invitationId = inv.body.data.invitation.id;

    const revoke = await request(app.getHttpServer())
      .delete(`${API}/organisations/current/invitations/${invitationId}`)
      .set(orgScoped(owner, orgId).header);
    expect(revoke.status).toBe(200);

    // A user with the invited email tries to accept.
    const invitee = await request(app.getHttpServer())
      .post(`${API}/auth/register`)
      .send({ name: "Late Invitee", email, password: "Str0ngPassphrase!42" });
    const accept = await request(app.getHttpServer())
      .post(`${API}/organisations/invitations/accept`)
      .set("Cookie", (invitee.headers["set-cookie"] as unknown as string[]).join("; "))
      .send({ token });
    expect(accept.status).toBe(400);
  });

  it("cross-email acceptance is forbidden", async () => {
    const email = uniqueEmail();
    const inv = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(owner, orgId).header)
      .send({ email, role: "MEMBER" });
    // Owner (different email) tries to use the invite.
    const res = await request(app.getHttpServer())
      .post(`${API}/organisations/invitations/accept`)
      .set("Cookie", cookieHeader(owner.cookies))
      .send({ token: inv.body.data.token });
    expect(res.status).toBe(403);
  });

  it("removing a member revokes their sessions", async () => {
    // Fresh MEMBER session.
    const target = await register(app);
    const inv = await request(app.getHttpServer())
      .post(`${API}/organisations/current/invitations`)
      .set(orgScoped(owner, orgId).header)
      .send({ email: target.user.email, role: "MEMBER" });
    await request(app.getHttpServer())
      .post(`${API}/organisations/invitations/accept`)
      .set("Cookie", cookieHeader(target.cookies))
      .send({ token: inv.body.data.token });

    const membersRes = await request(app.getHttpServer())
      .get(`${API}/organisations/current/members`)
      .set(orgScoped(owner, orgId).header);
    const targetRow = membersRes.body.data.find(
      (m: { user: { email: string } }) => m.user.email === target.user.email,
    );
    const rm = await request(app.getHttpServer())
      .delete(`${API}/organisations/current/members/${targetRow.id}`)
      .set(orgScoped(owner, orgId).header);
    expect(rm.status).toBe(200);

    // The removed user's access token no longer passes the session check.
    const me = await request(app.getHttpServer())
      .get(`${API}/auth/me`)
      .set("Authorization", `Bearer ${target.accessToken}`);
    expect(me.status).toBe(401);
  });
});
