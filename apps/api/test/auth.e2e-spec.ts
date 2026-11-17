import request from "supertest";
import { API, PASSWORD, authed, bootstrap, register, uniqueEmail, uniqueOrgName } from "./helpers";
import { type INestApplication } from "@nestjs/common";

describe("Authentication (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await bootstrap());
  });

  afterAll(async () => {
    await app.close();
  });

  it("registers a user and starts a session", async () => {
    const email = uniqueEmail();
    const res = await request(app.getHttpServer()).post(`${API}/auth/register`).send({
      name: "Alice",
      email,
      password: PASSWORD,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.accessToken).toBeTruthy();
    const cookies = res.headers["set-cookie"] as unknown as string[];
    const cookieNames = cookies.map((c) => c.split("=")[0]);
    expect(cookieNames).toContain("at");
    expect(cookieNames).toContain("rt");
    // Refresh cookie must be path-scoped to the auth endpoints only.
    expect(cookies.find((c) => c.startsWith("rt="))!.toLowerCase()).toContain("path=/api/v1/auth");
  });

  it("rejects duplicate registration", async () => {
    const email = uniqueEmail();
    const payload = { name: "Bob", email, password: PASSWORD };
    await request(app.getHttpServer()).post(`${API}/auth/register`).send(payload);
    const res = await request(app.getHttpServer()).post(`${API}/auth/register`).send(payload);
    expect(res.status).toBe(409);
  });

  it("rejects weak passwords with validation details", async () => {
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/register`)
      .send({ name: "Weak", email: uniqueEmail(), password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.statusCode).toBe(400);
    expect(res.body.details).toBeDefined();
  });

  it("logs in and returns memberships", async () => {
    const session = await register(app, { organisationName: uniqueOrgName() });
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/login`)
      .send({ email: session.user.email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.memberships).toHaveLength(1);
    expect(res.body.data.user.memberships[0].role).toBe("OWNER");
  });

  it("rejects wrong password without leaking account existence", async () => {
    const session = await register(app);
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/login`)
      .send({ email: session.user.email, password: "WrongPassword!123" });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password");
  });

  it("rotates refresh tokens and detects reuse", async () => {
    const session = await register(app);
    const refreshCookie = session.cookies.find((c) => c.startsWith("rt="))!;

    // First refresh succeeds and issues a NEW refresh token.
    const res1 = await request(app.getHttpServer())
      .post(`${API}/auth/refresh`)
      .set("Cookie", [refreshCookie]);
    expect(res1.status).toBe(200);
    const newRefreshCookie = (res1.headers["set-cookie"] as unknown as string[]).find((c) =>
      c.startsWith("rt="),
    )!;

    // Reusing the OLD token must be treated as compromise.
    const res2 = await request(app.getHttpServer())
      .post(`${API}/auth/refresh`)
      .set("Cookie", [refreshCookie]);
    expect(res2.status).toBe(401);

    // And even the freshly-rotated token is now dead (all sessions revoked).
    const res3 = await request(app.getHttpServer())
      .post(`${API}/auth/refresh`)
      .set("Cookie", [newRefreshCookie]);
    expect(res3.status).toBe(401);
  });

  it("logout revokes the session", async () => {
    const session = await register(app);
    const refreshCookie = session.cookies.find((c) => c.startsWith("rt="))!;

    const out = await request(app.getHttpServer()).post(`${API}/auth/logout`).set(authed(session));
    expect(out.status).toBe(200);

    const res = await request(app.getHttpServer())
      .post(`${API}/auth/refresh`)
      .set("Cookie", [refreshCookie]);
    expect(res.status).toBe(401);
  });

  it("/auth/me requires authentication", async () => {
    const res = await request(app.getHttpServer()).get(`${API}/auth/me`);
    expect(res.status).toBe(401);
  });

  it("/auth/me returns the session user", async () => {
    const session = await register(app, { organisationName: "Me Co" });
    const res = await request(app.getHttpServer()).get(`${API}/auth/me`).set(authed(session));
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(session.user.email);
    expect(res.body.data.memberships).toHaveLength(1);
  });

  it("registering with organisationName creates an organisation owned by the caller", async () => {
    const session = await register(app, { organisationName: "Acme Industries" });
    expect(session.memberships).toHaveLength(1);
    const m = session.memberships[0]!;
    expect(m.role).toBe("OWNER");
    expect(m.organisationName).toBe("Acme Industries");
    expect(m.organisationSlug).toMatch(/acme-industries/);
  });
});
