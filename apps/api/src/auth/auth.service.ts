import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";
import { createSlug } from "../common/slug";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RequestMeta } from "../common/decorators";
import { SessionUserDto } from "@platform/shared-types";
import { RegisterDto, type LoginDto } from "./auth.dto";
import { TokenService } from "./token.service";
import { CryptoService } from "../common/crypto.service";
import { generateTotpSecret, otpauthUri, verifyTotp } from "./totp";
import { createHash, randomBytes } from "node:crypto";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";

const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
const MFA_CHALLENGE_TTL = 300; // 5 minutes

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly crypto: CryptoService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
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

    if (user.mfaEnabledAt) {
      // Second factor required: open a provisional session and hand back a
      // short-lived challenge token signed with a DIFFERENT key, so it can
      // never be used as an access token by JwtAuthGuard.
      const { sessionId } = await this.tokens.issueRefreshToken(user.id, meta);
      const challenge = await this.jwt.signAsync(
        { sub: user.id, sid: sessionId },
        {
          secret: this.mfaSecret(),
          expiresIn: MFA_CHALLENGE_TTL,
        },
      );
      return { mfaRequired: true as const, challengeToken: challenge };
    }

    return this.startSession(user.id, meta);
  }

  private mfaSecret(): string {
    // Derived from (never equal to) the access-token secret.
    return createHash("sha256")
      .update(`mfa:${this.config.get<string>("JWT_ACCESS_SECRET") ?? "dev"}`)
      .digest("hex");
  }

  /** Step 1 of TOTP enrollment: returns a secret to configure in an authenticator app. */
  async mfaEnroll(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.mfaEnabledAt) throw new ConflictException("MFA is already enabled");
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: this.crypto.encrypt(secret) },
    });
    return { secret, otpauthUri: otpauthUri(secret, user.email) };
  }

  /** Step 2: verify a code and enable MFA; recovery codes are returned once. */
  async mfaEnable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret) throw new BadRequestException("Start enrollment first");
    const secret = this.crypto.decrypt(user.mfaSecret);
    if (!verifyTotp(secret, code)) throw new UnauthorizedException("Invalid authenticator code");
    const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(6).toString("base64url"));
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaEnabledAt: new Date(),
        mfaRecoveryHashes: recoveryCodes.map((c) => createHash("sha256").update(c).digest("hex")),
      },
    });
    await this.audit.recordPlatform({
      actorType: "USER", actorUserId: userId, action: "auth.mfa_enabled", resourceType: "user", resourceId: userId,
    });
    return { enabled: true, recoveryCodes };
  }

  async mfaDisable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaEnabledAt || !user.mfaSecret) throw new BadRequestException("MFA is not enabled");
    if (!verifyTotp(this.crypto.decrypt(user.mfaSecret), code)) {
      throw new UnauthorizedException("Invalid authenticator code");
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabledAt: null, mfaSecret: null, mfaRecoveryHashes: [] },
    });
    await this.audit.recordPlatform({
      actorType: "USER", actorUserId: userId, action: "auth.mfa_disabled", resourceType: "user", resourceId: userId,
    });
    return { enabled: false };
  }

  /** Completes a password+OTP login using the short-lived challenge token. */
  async mfaLogin(challengeToken: string, code: string, meta: RequestMeta) {
    let payload: { sub: string; sid: string };
    try {
      payload = await this.jwt.verifyAsync<{ sub: string; sid: string }>(challengeToken, { secret: this.mfaSecret() });
    } catch {
      throw new UnauthorizedException("MFA challenge expired or invalid");
    }
    // The challenge maps to a provisional session; it is single-use.
    const provisional = await this.prisma.session.findUnique({ where: { id: payload.sid } });
    if (!provisional || provisional.revokedAt || provisional.expiresAt < new Date()) {
      throw new UnauthorizedException("MFA challenge already used or expired");
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: payload.sub } });
    if (!user.mfaEnabledAt || !user.mfaSecret) throw new UnauthorizedException("MFA is not enabled");

    let accepted = verifyTotp(this.crypto.decrypt(user.mfaSecret), code);
    if (!accepted && user.mfaRecoveryHashes.length > 0) {
      const hash = createHash("sha256").update(code.trim()).digest("hex");
      const index = user.mfaRecoveryHashes.indexOf(hash);
      if (index >= 0) {
        accepted = true;
        // Recovery codes are single-use.
        const remaining = [...user.mfaRecoveryHashes];
        remaining.splice(index, 1);
        await this.prisma.user.update({ where: { id: user.id }, data: { mfaRecoveryHashes: remaining } });
      }
    }
    if (!accepted) {
      await this.audit.recordPlatform({
        actorType: "USER", actorUserId: user.id, action: "auth.mfa_failed", resourceType: "user", resourceId: user.id, ...meta,
      });
      throw new UnauthorizedException("Invalid authenticator code or recovery code");
    }
    // Provisional session is no longer needed.
    await this.tokens.revokeSession(payload.sid);
    return this.startSession(user.id, meta);
  }

  /** Request a password reset. In non-production the token is returned for
   *  testing (labelled sandbox); production requires a connected email provider. */
  async requestPasswordReset(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    const raw = randomBytes(32).toString("base64url");
    if (user) {
      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: createHash("sha256").update(raw).digest("hex"),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      await this.audit.recordPlatform({
        actorType: "SYSTEM", actorLabel: "password-reset", action: "auth.password_reset_requested",
        resourceType: "user", resourceId: user.id,
      });
    }
    // Sandbox convenience only: never returned for unknown emails, and never in
    // production (where a real email provider delivers the link).
    const sandboxToken =
      user && process.env["NODE_ENV"] !== "production" ? raw : undefined;
    return { accepted: true, ...(sandboxToken ? { sandboxToken, expiresInMinutes: 30 } : {}) };
  }

  /** Authenticated password change; revokes every other session. */
  async changePassword(
    userId: string,
    currentSessionId: string | undefined,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const ok = await verify(user.passwordHash, currentPassword, ARGON2_OPTIONS).catch(() => false);
    if (!ok) throw new UnauthorizedException("Current password is incorrect");
    if (currentPassword === newPassword) {
      throw new BadRequestException("New password must be different from the current password");
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hash(newPassword, ARGON2_OPTIONS) },
    });
    await this.tokens.revokeAllForUser(userId, currentSessionId);
    await this.audit.recordPlatform({
      actorType: "USER",
      actorUserId: userId,
      action: "auth.password_changed",
      resourceType: "user",
      resourceId: userId,
      ...meta,
    });
    return { changed: true };
  }

  async resetPassword(token: string, newPassword: string) {    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: createHash("sha256").update(token).digest("hex") },
    });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException("Reset link is invalid or expired");
    }
    const passwordHash = await hash(newPassword, ARGON2_OPTIONS);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);
    await this.tokens.revokeAllForUser(record.userId);
    await this.audit.recordPlatform({
      actorType: "SYSTEM", actorLabel: "password-reset", action: "auth.password_changed",
      resourceType: "user", resourceId: record.userId,
    });
    return { changed: true };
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

  /**
   * Account erasure (DPDP/GDPR "right to be forgotten").
   *
   * The row is anonymised rather than deleted so that audit records keep their
   * referential integrity and no orphaned business data appears. Ownership of
   * any organisation must be transferred first — a sole OWNER cannot erase
   * themselves and strand the tenant.
   */
  async deleteAccount(userId: string, password: string, meta: RequestMeta) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const ok = await verify(user.passwordHash, password, ARGON2_OPTIONS).catch(() => false);
    if (!ok) throw new UnauthorizedException("Password is incorrect");

    const owned = await this.prisma.organisationMember.findMany({
      where: { userId, role: "OWNER", organisation: { deletedAt: null, deletionRequestedAt: null } },
      include: { organisation: { include: { _count: { select: { members: true } } } } },
    });
    const blocking = owned.filter((m) => m.organisation._count.members > 1);
    if (blocking.length > 0) {
      throw new BadRequestException(
        `Transfer ownership first: ${blocking.map((m) => m.organisation.name).join(", ")}`,
      );
    }

    await this.tokens.revokeAllForUser(userId);
    await this.prisma.$transaction([
      this.prisma.organisationMember.deleteMany({ where: { userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          email: `deleted-${userId}@deleted.invalid`,
          name: "Deleted user",
          passwordHash: await hash(randomBytes(32).toString("hex"), ARGON2_OPTIONS),
          status: "DELETED",
          deletedAt: new Date(),
          mfaEnabledAt: null,
          mfaSecret: null,
          mfaRecoveryHashes: [],
        },
      }),
    ]);
    await this.audit.recordPlatform({
      actorType: "USER",
      actorUserId: userId,
      action: "auth.account_deleted",
      resourceType: "user",
      resourceId: userId,
      ...meta,
    });
    return { deleted: true };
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
      include: {
        organisation: true,
        customRole: { include: { permissions: { include: { permission: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((m) => ({
      organisationId: m.organisationId,
      organisationName: m.organisation.name,
      organisationSlug: m.organisation.slug,
      plan: m.organisation.plan,
      role: m.role,
      ...(m.customRole
        ? { permissionOverrides: m.customRole.permissions.map((p) => p.permission.name) }
        : {}),
    }));
  }
}

function toSessionUser(
  user: { id: string; email: string; name: string; status: string; mfaEnabledAt?: Date | null },
  memberships: SessionUserDto["memberships"],
): SessionUserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    status: user.status,
    mfaEnabled: Boolean(user.mfaEnabledAt),
    memberships,
  };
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
