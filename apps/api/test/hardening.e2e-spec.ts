import request from "supertest";
import { type INestApplication } from "@nestjs/common";
import {
  API,
  type TestSession,
  authed,
  bootstrap,
  cookieHeader,
  orgScoped,
  register,
  uniqueEmail,
  uniqueOrgName,
  PASSWORD,
} from "./helpers";
import { totpCode } from "../src/auth/totp";

const NEW_PASSWORD = "N3wPassphrase!2026";

describe("Auth hardening: MFA, password reset, account deletion (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await bootstrap());
  });

  afterAll(async () => {
    await app.close();
  });

  describe("TOTP two-factor authentication", () => {
    let session: TestSession;
    let secret: string;
    let recoveryCodes: string[];

    beforeAll(async () => {
      session = await register(app, { organisationName: uniqueOrgName() });
    });

    it("starts enrollment and returns a scannable secret", async () => {
      const res = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/enroll`)
        .set(authed(session));
      expect(res.status).toBe(201);
      secret = res.body.data.secret;
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(res.body.data.otpauthUri).toContain("otpauth://totp/");
    });

    it("rejects an invalid code when enabling", async () => {
      const res = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/enable`)
        .set(authed(session))
        .send({ code: "000000" });
      expect(res.status).toBe(401);
    });

    it("enables MFA and issues one-time recovery codes", async () => {
      const res = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/enable`)
        .set(authed(session))
        .send({ code: totpCode(secret) });
      expect(res.status).toBe(200);
      expect(res.body.data.enabled).toBe(true);
      recoveryCodes = res.body.data.recoveryCodes;
      expect(recoveryCodes).toHaveLength(8);
    });

    it("requires the second factor at login and issues no session cookies yet", async () => {
      const res = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.data.mfaRequired).toBe(true);
      expect(res.body.data.challengeToken).toBeTruthy();
      expect(res.headers["set-cookie"]).toBeUndefined();
    });

    it("rejects a wrong TOTP and accepts a valid one", async () => {
      const login = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      const challengeToken = login.body.data.challengeToken as string;

      const wrong = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/login`)
        .send({ challengeToken, code: "000000" });
      expect(wrong.status).toBe(401);

      const ok = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/login`)
        .send({ challengeToken, code: totpCode(secret) });
      expect(ok.status).toBe(200);
      expect(ok.body.data.user.email).toBe(session.user.email);
      const cookies = (ok.headers["set-cookie"] as unknown as string[]) ?? [];
      expect(cookies.map((c) => c.split("=")[0])).toContain("at");
    });

    it("cannot reuse an MFA challenge token after a successful login", async () => {
      const login = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      const challengeToken = login.body.data.challengeToken as string;
      await request(app.getHttpServer())
        .post(`${API}/auth/mfa/login`)
        .send({ challengeToken, code: totpCode(secret) });

      const replay = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/login`)
        .send({ challengeToken, code: totpCode(secret) });
      expect(replay.status).toBe(401);
    });

    it("accepts a recovery code exactly once", async () => {
      const code = recoveryCodes[0]!;
      const login = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });

      const first = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/login`)
        .send({ challengeToken: login.body.data.challengeToken, code });
      expect(first.status).toBe(200);

      const login2 = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      const second = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/login`)
        .send({ challengeToken: login2.body.data.challengeToken, code });
      expect(second.status).toBe(401);
    });

    it("disables MFA only with a valid code", async () => {
      const login = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      const cookies = (
        (
          await request(app.getHttpServer())
            .post(`${API}/auth/mfa/login`)
            .send({ challengeToken: login.body.data.challengeToken, code: totpCode(secret) })
        ).headers["set-cookie"] as unknown as string[]
      ) ?? [];

      const wrong = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/disable`)
        .set("Cookie", cookieHeader(cookies))
        .send({ code: "000000" });
      expect(wrong.status).toBe(401);

      const ok = await request(app.getHttpServer())
        .post(`${API}/auth/mfa/disable`)
        .set("Cookie", cookieHeader(cookies))
        .send({ code: totpCode(secret) });
      expect(ok.status).toBe(200);

      const plainLogin = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      expect(plainLogin.body.data.mfaRequired).toBeUndefined();
      expect(plainLogin.body.data.user.email).toBe(session.user.email);
    });
  });

  describe("password reset and change", () => {
    let session: TestSession;

    beforeAll(async () => {
      session = await register(app, { organisationName: uniqueOrgName() });
    });

    it("does not reveal whether an email exists", async () => {
      const res = await request(app.getHttpServer())
        .post(`${API}/auth/password-reset/request`)
        .send({ email: uniqueEmail("missing") });
      expect(res.status).toBe(200);
      expect(res.body.data.accepted).toBe(true);
      // No sandbox token is returned for unknown accounts.
      expect(res.body.data.sandboxToken).toBeUndefined();
    });

    it("resets the password with a single-use token", async () => {
      const req = await request(app.getHttpServer())
        .post(`${API}/auth/password-reset/request`)
        .send({ email: session.user.email });
      const token = req.body.data.sandboxToken as string;
      expect(token).toBeTruthy();

      const confirm = await request(app.getHttpServer())
        .post(`${API}/auth/password-reset/confirm`)
        .send({ token, newPassword: NEW_PASSWORD });
      expect(confirm.status).toBe(200);

      const replay = await request(app.getHttpServer())
        .post(`${API}/auth/password-reset/confirm`)
        .send({ token, newPassword: NEW_PASSWORD });
      expect(replay.status).toBe(400);

      const oldLogin = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: NEW_PASSWORD });
      expect(newLogin.status).toBe(200);
    });

    it("changes password with the current password and rejects a wrong one", async () => {
      // The reset above revoked all sessions, so sign in with the new password.
      const login = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: NEW_PASSWORD });
      expect(login.status).toBe(200);
      const freshCookies = (login.headers["set-cookie"] as unknown as string[]) ?? [];

      const wrong = await request(app.getHttpServer())
        .post(`${API}/auth/password/change`)
        .set("Cookie", cookieHeader(freshCookies))
        .send({ currentPassword: "Wrong!Passphrase9", newPassword: "An0therPassphrase!7" });
      expect(wrong.status).toBe(401);

      const ok = await request(app.getHttpServer())
        .post(`${API}/auth/password/change`)
        .set("Cookie", cookieHeader(freshCookies))
        .send({ currentPassword: NEW_PASSWORD, newPassword: "An0therPassphrase!7" });
      expect(ok.status).toBe(200);
    });
  });

  describe("account deletion", () => {
    it("requires the correct password and erases the account", async () => {
      const session = await register(app, { organisationName: uniqueOrgName() });

      const wrong = await request(app.getHttpServer())
        .post(`${API}/auth/account/delete`)
        .set(authed(session))
        .send({ password: "Wrong!Passphrase9" });
      expect(wrong.status).toBe(401);

      const ok = await request(app.getHttpServer())
        .post(`${API}/auth/account/delete`)
        .set(authed(session))
        .send({ password: PASSWORD });
      expect(ok.status).toBe(200);

      const login = await request(app.getHttpServer())
        .post(`${API}/auth/login`)
        .send({ email: session.user.email, password: PASSWORD });
      expect(login.status).toBe(401);

      // The original email is released: registration starts a fresh account.
      const reRegister = await request(app.getHttpServer())
        .post(`${API}/auth/register`)
        .send({ name: "Returning", email: session.user.email, password: PASSWORD });
      expect(reRegister.status).toBe(201);
    });
  });

  describe("custom roles", () => {
    let owner: TestSession;
    let memberSession: TestSession;
    let orgId: string;

    beforeAll(async () => {
      owner = await register(app, { organisationName: uniqueOrgName() });
      orgId = owner.memberships[0]!.organisationId;
      memberSession = await register(app);

      const inv = await request(app.getHttpServer())
        .post(`${API}/organisations/current/invitations`)
        .set(orgScoped(owner, orgId).header)
        .send({ email: memberSession.user.email, role: "VIEWER" });
      const acc = await request(app.getHttpServer())
        .post(`${API}/organisations/invitations/accept`)
        .set("Cookie", cookieHeader(memberSession.cookies))
        .send({ token: inv.body.data.token });
      expect(acc.status).toBe(200);
    });

    it("creates a role, and its permissions gate the assigned member", async () => {
      const created = await request(app.getHttpServer())
        .post(`${API}/organisations/current/roles`)
        .set(orgScoped(owner, orgId).header)
        .send({
          name: "Lead editor",
          description: "Can write leads",
          permissions: ["org:read", "leads:read", "leads:write"],
        });
      expect(created.status).toBe(201);

      const list = await request(app.getHttpServer())
        .get(`${API}/organisations/current/roles`)
        .set(orgScoped(owner, orgId).header);
      expect(list.status).toBe(200);
      const role = list.body.data.find((r: { name: string }) => r.name === "Lead editor");
      expect(role.permissions).toEqual(["org:read", "leads:read", "leads:write"]);

      const members = await request(app.getHttpServer())
        .get(`${API}/organisations/current/members`)
        .set(orgScoped(owner, orgId).header);
      const membership = members.body.data.find(
        (m: { email: string }) => m.email === memberSession.user.email,
      );

      // Before assignment a VIEWER cannot create leads.
      const before = await request(app.getHttpServer())
        .post(`${API}/leads/import`)
        .set(orgScoped(memberSession, orgId).header)
        .send({ rows: [{ email: uniqueEmail("lead") }] });
      expect(before.status).toBe(403);

      const assign = await request(app.getHttpServer())
        .post(`${API}/organisations/current/roles/assign/${membership.id}`)
        .set(orgScoped(owner, orgId).header)
        .send({ customRoleId: role.id });
      expect(assign.status).toBe(201);

      // The custom role grants leads:write, so the same request now succeeds.
      const after = await request(app.getHttpServer())
        .post(`${API}/leads/import`)
        .set(orgScoped(memberSession, orgId).header)
        .send({ rows: [{ email: uniqueEmail("lead") }] });
      expect(after.status).toBe(201);

      // ...but it does NOT grant campaigns:read, unlike the VIEWER matrix.
      const campaigns = await request(app.getHttpServer())
        .get(`${API}/campaigns`)
        .set(orgScoped(memberSession, orgId).header);
      expect(campaigns.status).toBe(403);
    });

    it("rejects unknown permissions and duplicate names", async () => {
      const badPerm = await request(app.getHttpServer())
        .post(`${API}/organisations/current/roles`)
        .set(orgScoped(owner, orgId).header)
        .send({ name: "Bad", permissions: ["leads:destroy"] });
      expect(badPerm.status).toBe(400);

      const duplicate = await request(app.getHttpServer())
        .post(`${API}/organisations/current/roles`)
        .set(orgScoped(owner, orgId).header)
        .send({ name: "Lead editor", permissions: ["org:read"] });
      expect(duplicate.status).toBe(409);
    });

    it("prevents deletion while members are assigned", async () => {
      const list = await request(app.getHttpServer())
        .get(`${API}/organisations/current/roles`)
        .set(orgScoped(owner, orgId).header);
      const role = list.body.data.find((r: { name: string }) => r.name === "Lead editor");

      const del = await request(app.getHttpServer())
        .delete(`${API}/organisations/current/roles/${role.id}`)
        .set(orgScoped(owner, orgId).header);
      expect(del.status).toBe(409);
    });

    it("requires settings:manage to manage roles", async () => {
      const res = await request(app.getHttpServer())
        .post(`${API}/organisations/current/roles`)
        .set(orgScoped(memberSession, orgId).header)
        .send({ name: "Sneaky", permissions: ["org:read"] });
      expect(res.status).toBe(403);
    });
  });

  describe("organisation export and deletion", () => {
    let owner: TestSession;
    let orgId: string;

    beforeAll(async () => {
      owner = await register(app, { organisationName: uniqueOrgName() });
      orgId = owner.memberships[0]!.organisationId;
    });

    it("exports organisation data without provider secrets", async () => {
      const lead = await request(app.getHttpServer())
        .post(`${API}/leads/import`)
        .set(orgScoped(owner, orgId).header)
        .send({ rows: [{ email: uniqueEmail("export"), contactName: "Exportable" }] });
      expect(lead.status).toBe(201);

      await request(app.getHttpServer())
        .put(`${API}/integrations/EMAIL/resend`)
        .set(orgScoped(owner, orgId).header)
        .send({ secrets: { apiKey: "super-secret-value" }, config: { fromAddress: "a@b.test" } });

      const res = await request(app.getHttpServer())
        .get(`${API}/organisations/current/export`)
        .set(orgScoped(owner, orgId).header);
      expect(res.status).toBe(200);
      expect(res.body.data.organisation.id).toBe(orgId);
      expect(JSON.stringify(res.body.data)).toContain("Exportable");
      expect(JSON.stringify(res.body.data)).not.toContain("super-secret-value");
      expect(res.body.data.integrations.credentials[0]).not.toHaveProperty("encryptedSecrets");
    });

    it("schedules deletion only with the exact slug, blocks access, and can be cancelled", async () => {
      const summary = await request(app.getHttpServer())
        .get(`${API}/organisations/current`)
        .set(orgScoped(owner, orgId).header);
      const slug = summary.body.data.slug as string;

      const wrong = await request(app.getHttpServer())
        .post(`${API}/organisations/current/deletion-request`)
        .set(orgScoped(owner, orgId).header)
        .send({ confirmation: "nope" });
      expect(wrong.status).toBe(400);

      const ok = await request(app.getHttpServer())
        .post(`${API}/organisations/current/deletion-request`)
        .set(orgScoped(owner, orgId).header)
        .send({ confirmation: slug });
      expect(ok.status).toBe(201);
      expect(ok.body.data.purgeAfter).toBeTruthy();

      // Normal tenant actions are blocked while deletion is pending.
      const blocked = await request(app.getHttpServer())
        .get(`${API}/leads`)
        .set(orgScoped(owner, orgId).header);
      expect(blocked.status).toBe(403);

      // Export and cancellation remain available.
      const exportRes = await request(app.getHttpServer())
        .get(`${API}/organisations/current/export`)
        .set(orgScoped(owner, orgId).header);
      expect(exportRes.status).toBe(200);

      const cancel = await request(app.getHttpServer())
        .delete(`${API}/organisations/current/deletion-request`)
        .set(orgScoped(owner, orgId).header);
      expect(cancel.status).toBe(200);

      const restored = await request(app.getHttpServer())
        .get(`${API}/leads`)
        .set(orgScoped(owner, orgId).header);
      expect(restored.status).toBe(200);
    });
  });

  it("serves Prometheus metrics outside production", async () => {
    const res = await request(app.getHttpServer()).get(`${API}/metrics`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/plain");
    expect(res.text).toContain("# TYPE http_request_duration_ms histogram");
  });

  it("echoes a request id on errors for support correlation", async () => {
    const res = await request(app.getHttpServer()).get(`${API}/leads`);
    expect(res.status).toBe(401);
    expect(res.body.requestId).toBeTruthy();
  });
});
