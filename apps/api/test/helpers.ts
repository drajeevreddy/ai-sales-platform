import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { randomBytes } from "node:crypto";
import { AppModule } from "../src/app.module";
import { setupApp } from "../src/setup-app";
import { PrismaService } from "../src/prisma/prisma.service";

export const API = "/api/v1";
export const PASSWORD = "Str0ngPassphrase!42";

export interface TestSession {
  accessToken: string;
  cookies: string[];
  user: { id: string; email: string; name: string; status: string };
  memberships: Array<{
    organisationId: string;
    organisationName: string;
    organisationSlug: string;
    plan: string;
    role: string;
  }>;
}

export async function bootstrap(): Promise<{ app: INestApplication; prisma: PrismaService }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  setupApp(app, { docs: false });
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export function uniqueEmail(prefix = "user"): string {
  return `${prefix}.${Date.now()}.${randomBytes(4).toString("hex")}@test.local`;
}

export function uniqueOrgName(): string {
  return `Org ${randomBytes(4).toString("hex")}`;
}

export async function register(
  app: INestApplication,
  opts: { organisationName?: string } = {},
): Promise<TestSession> {
  const res = await request(app.getHttpServer())
    .post(`${API}/auth/register`)
    .send({
      name: "Test User",
      email: uniqueEmail(),
      password: PASSWORD,
      ...(opts.organisationName ? { organisationName: opts.organisationName } : {}),
    });
  if (res.status !== 201) {
    throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return {
    accessToken: res.body.data.accessToken,
    cookies: (res.headers["set-cookie"] as unknown as string[]) ?? [],
    user: res.body.data.user,
    memberships: res.body.data.user.memberships,
  };
}

/** "name=value; name2=value2" from a session's set-cookie strings. */
export function cookieHeader(cookies: string[]): string {
  return cookies
    .filter((c) => c.trim().length > 0)
    .map((c) => c.split(";")[0]!)
    .join("; ");
}

/** Authentication headers for a session's cookies. */
export function authed(session: TestSession): { Cookie: string } {
  return { Cookie: cookieHeader(session.cookies) };
}

export function orgScoped(session: TestSession, organisationId?: string) {
  const org = organisationId ?? session.memberships[0]?.organisationId;
  if (!org) throw new Error("session has no organisation");
  return {
    header: { Cookie: cookieHeader(session.cookies), "x-organisation-id": org },
  };
}
