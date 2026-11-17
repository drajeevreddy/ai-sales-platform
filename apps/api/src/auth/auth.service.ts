import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";
import { randomBytes } from "node:crypto";
import { createSlug } from "../common/slug";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RequestMeta } from "../common/decorators";
import { SessionUserDto } from "@platform/shared-types";
import { RegisterDto, type LoginDto } from "./auth.dto";
import { TokenService } from "./token.service";

const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterDto, meta: RequestMeta) {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("An account with this email already exists");
    }

    const passwordHash = await hash(dto.password, ARGON2_OPTIONS);
    const user = await this.prisma.user.create({
      data: { email, name: dto.name.trim(), passwordHash },
    });

    await this.audit.recordPlatform({
      actorType: "USER",
      actorUserId: user.id,
      action: "auth.user.registered",
      resourceType: "user",
      resourceId: user.id,
      ...meta,
    });

    let memberships: SessionUserDto["memberships"] = [];
    if (dto.organisationName) {
      memberships = await this.createOrganisationForUser(user.id, dto.organisationName, meta);
    }

    return this.startSession(user.id, meta, memberships);
  }

  async login(dto: LoginDto, meta: RequestMeta) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const passwordOk =
      user &&
      user.status === "ACTIVE" &&
      !user.deletedAt &&
      (await verify(user.passwordHash, dto.password, ARGON2_OPTIONS).catch(() => false));

    if (!user || !passwordOk) {
      if (user) {
        await this.audit.recordPlatform({
          actorType: "USER",
          actorUserId: user.id,
          action: "auth.login.failed",
          resourceType: "user",
          resourceId: user.id,
          ...meta,
        });
      }
      throw new UnauthorizedException("Invalid email or password");
    }

    return this.startSession(user.id, meta);
  }

  async refresh(rawRefreshToken: string, meta: RequestMeta) {
    const rotated = await this.tokens.rotateRefreshToken(rawRefreshToken, meta);
    const [user, memberships] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: rotated.userId } }),
      this.listMemberships(rotated.userId),
    ]);
    if (!user) throw new UnauthorizedException("Account unavailable");

    const accessToken = await this.tokens.generateAccessToken(user.id, rotated.sessionId);
    return {
      user: toSessionUser(user, memberships),
      accessToken,
      refreshToken: rotated.refreshToken,
    };
  }

  async logout(sessionId: string | undefined, userId: string, meta: RequestMeta): Promise<void> {
    if (sessionId) await this.tokens.revokeSession(sessionId);
    await this.audit.recordPlatform({
      actorType: "USER",
      actorUserId: userId,
      action: "auth.logout",
      resourceType: "session",
      resourceId: sessionId,
      ...meta,
    });
  }

  async me(userId: string): Promise<SessionUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException("Account unavailable");
    return toSessionUser(user, await this.listMemberships(userId));
  }

  async createOrganisationForUser(userId: string, name: string, meta: RequestMeta) {
    const organisation = await this.prisma.organisation.create({
      data: { name: name.trim(), slug: await createUniqueSlug(name, this.prisma) },
    });
    await this.prisma.organisationMember.create({
      data: { organisationId: organisation.id, userId, role: "OWNER" },
    });

    await this.audit.recordPlatform({
      actorType: "USER",
      actorUserId: userId,
      organisationId: organisation.id,
      action: "org.created",
      resourceType: "organisation",
      resourceId: organisation.id,
      metadata: { name: organisation.name },
      ...meta,
    });
    await this.audit.recordForOrg(
      organisation.id,
      {
        actorType: "USER",
        actorUserId: userId,
        action: "members.owner_assigned",
        resourceType: "membership",
      },
      meta,
    );

    return this.listMemberships(userId);
  }

  private async startSession(
    userId: string,
    meta: RequestMeta,
    knownMemberships?: SessionUserDto["memberships"],
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const { sessionId, refreshToken, expiresAt } = await this.tokens.issueRefreshToken(userId, meta);
    const accessToken = await this.tokens.generateAccessToken(userId, sessionId);
    const memberships = knownMemberships ?? (await this.listMemberships(userId));
    return {
      user: toSessionUser(user, memberships),
      accessToken,
      refreshToken,
      refreshExpiresAt: expiresAt.toISOString(),
    };
  }

  private async listMemberships(userId: string): Promise<SessionUserDto["memberships"]> {
    const rows = await this.prisma.organisationMember.findMany({
      where: { userId, organisation: { deletedAt: null } },
      include: { organisation: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((m) => ({
      organisationId: m.organisationId,
      organisationName: m.organisation.name,
      organisationSlug: m.organisation.slug,
      plan: m.organisation.plan,
      role: m.role,
    }));
  }
}

function toSessionUser(
  user: { id: string; email: string; name: string; status: string },
  memberships: SessionUserDto["memberships"],
): SessionUserDto {
  return { id: user.id, email: user.email, name: user.name, status: user.status, memberships };
}

export async function createUniqueSlug(name: string, prisma: PrismaService): Promise<string> {
  const base = createSlug(name) || "org";
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${randomBytes(3).toString("hex")}`;
    const taken = await prisma.organisation.findUnique({ where: { slug: candidate } });
    if (!taken) return candidate;
  }
  return `${base}-${randomBytes(6).toString("hex")}`;
}
