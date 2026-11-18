import { request as httpRequest } from "node:http";
import { type INestApplication } from "@nestjs/common";
import { API, bootstrap, cookieHeader, register, uniqueOrgName } from "./helpers";

/** Opens the SSE endpoint and resolves as soon as the response headers arrive.
 *  The body is never read (the stream is long-lived), so the socket is destroyed
 *  immediately afterwards. */
function openStream(
  server: { address: () => unknown },
  path: string,
  cookies: string[],
): Promise<{ status: number; headers: Record<string, string | string[] | undefined> }> {
  const address = server.address() as { port: number };
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port: address.port,
        path,
        method: "GET",
        headers: cookies.length > 0 ? { Cookie: cookieHeader(cookies) } : {},
      },
      (res) => {
        resolve({ status: res.statusCode ?? 0, headers: res.headers });
        req.destroy();
        res.destroy();
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("Real-time event stream (e2e)", () => {
  let app: INestApplication;
  let cookies: string[];
  let otherCookies: string[];
  let orgId: string;
  let server: { address: () => unknown; listen: (p: number, cb: () => void) => void };

  beforeAll(async () => {
    ({ app } = await bootstrap());
    const session = await register(app, { organisationName: uniqueOrgName() });
    cookies = session.cookies;
    orgId = session.memberships[0]!.organisationId;
    const outsider = await register(app, { organisationName: uniqueOrgName() });
    otherCookies = outsider.cookies;

    server = app.getHttpServer() as unknown as typeof server;
    // Supertest starts the server per request; a raw HTTP client needs it kept
    // open, so it is listened on here (auto-closed by app.close()).
    await new Promise<void>((resolve) => server.listen(0, resolve));
  });

  afterAll(async () => {
    await app.close();
  });

  it("requires authentication", async () => {
    const res = await openStream(server, `${API}/events/stream?organisationId=${orgId}`, []);
    expect(res.status).toBe(401);
  });

  it("requires an organisationId", async () => {
    const res = await openStream(server, `${API}/events/stream`, cookies);
    expect(res.status).toBe(400);
  });

  it("rejects a user who is not a member of the requested organisation", async () => {
    const res = await openStream(server, `${API}/events/stream?organisationId=${orgId}`, otherCookies);
    expect(res.status).toBe(401);
  });

  it("rejects a malformed organisationId without touching the database", async () => {
    const res = await openStream(server, `${API}/events/stream?organisationId=not-a-uuid`, cookies);
    expect(res.status).toBe(400);
  });

  it("opens a text/event-stream for a member", async () => {
    const res = await openStream(server, `${API}/events/stream?organisationId=${orgId}`, cookies);
    expect(res.status).toBe(200);
    expect(String(res.headers["content-type"])).toContain("text/event-stream");
    expect(String(res.headers["cache-control"])).toContain("no-cache");
    // Proxies must not buffer the stream (nginx reads this header).
    expect(String(res.headers["x-accel-buffering"])).toBe("no");
  });
});
