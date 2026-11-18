import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@platform/db";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RequestMeta } from "../common/decorators";
import { AppEnv } from "../config/env";
import { AccessPayload } from "./jwt-auth.guard";

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/**
 * Refresh tokens are generation-based: every rotation revokes the current
 * session row (keeping its hash) and creates a new one. Presenting a hash
 * that maps to an already-revoked row is therefore provable reuse — treated
 * as token compromise: ALL sessions of the user are revoked (ADR-0004).
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  async generateAccessToken(userId: string, sessionId: string): Promise<string> {
    const ttl = this.config.get("ACCESS_TOKEN_TTL_SECONDS", { infer: true });
    return this.jwt.signAsync({ sub: userId, sid: sessionId } satisfies AccessPayload, {
      secret: this.config.get("JWT_ACCESS_SECRET", { infer: true }),
      expiresIn: ttl,
    });
  }

  /** Creates a session row and returns the raw (never stored) refresh token. */
  async issueRefreshToken(
    userId: string,
    meta: RequestMeta,
  ): Promise<{ sessionId: string; refreshToken: string; expiresAt: Date }> {
    const { session, raw } = await this.createSessionGeneration(userId, meta);
    return { sessionId: session.id, refreshToken: raw, expiresAt: session.expiresAt };
  }

  /** Validates and rotates a refresh token with reuse detection. */
  async rotateRefreshToken(
    rawToken: string,
    meta: RequestMeta,
  ): Promise<{ userId: string; sessionId: string; refreshToken: string }> {
    const hash = hashToken(rawToken);
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hash },
      include: { user: true },
    });

    if (!session) throw new UnauthorizedException("Invalid refresh token");

    const reuseDetected = session.revokedAt !== null;
    const unusable =
      session.expiresAt < new Date() || session.user.status !== "ACTIVE" || !!session.user.deletedAt;

    if (reuseDetected || unusable) {
      // A revoked/expired token being presented again indicates possible reuse
      // or a stale client: fail closed and revoke everything for this user.
      await this.revokeAllForUser(session.userId);
      await this.audit.recordPlatform({
        actorType: "USER",
        actorUserId: session.userId,
        action: "auth.refresh.rejected",
        resourceType: "session",
        resourceId: session.id,
        metadata: {
          reason: reuseDetected ? "revoked_token_reuse" : "expired_or_inactive",
        },
        ...meta,
      });
      throw new UnauthorizedException("Refresh token no longer valid");
    }

    // Rotate: revoke the current generation, issue a new one.
    const next = await this.prisma.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), lastUsedAt: new Date(), ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      });
      return this.createSessionGenerationTx(tx, session.userId, meta);
    });

    return { userId: session.userId, sessionId: next.session.id, refreshToken: next.raw };
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
  }

  private async createSessionGeneration(
    userId: string,
    meta: RequestMeta,
  ): Promise<{ session: { id: string; expiresAt: Date }; raw: string }> {
    return this.prisma.$transaction((tx) => this.createSessionGenerationTx(tx, userId, meta));
  }

  private async createSessionGenerationTx(
    tx: Prisma.TransactionClient,
    userId: string,
    meta: RequestMeta,
  ): Promise<{ session: { id: string; expiresAt: Date }; raw: string }> {
    const ttl = this.config.get("REFRESH_TOKEN_TTL_SECONDS", { infer: true });
    const raw = randomBytes(48).toString("base64url");
    const expiresAt = new Date(Date.now() + ttl * 1000);
    const session = await tx.session.create({
      data: {
        userId,
        refreshTokenHash: hashToken(raw),
        expiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
    return { session, raw };
  }
}
