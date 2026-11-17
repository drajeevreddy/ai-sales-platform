import { CanActivate, type ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../prisma/prisma.service";
import { IS_PUBLIC_KEY } from "../common/constants";
import { COOKIE_ACCESS, type AuthenticatedUser } from "../common/request-context";

export interface AccessPayload {
  sub: string;
  sid: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const payload = await this.extractPayload(req);
    if (!payload) throw new UnauthorizedException("Missing or invalid access token");

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.status !== "ACTIVE" || user.deletedAt) {
      throw new UnauthorizedException("Account unavailable");
    }

    const session = await this.prisma.session.findUnique({ where: { id: payload.sid } });
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException("Session expired or revoked");
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      status: user.status,
    } satisfies AuthenticatedUser;
    req.sessionId = session.id;
    return true;
  }

  private async extractPayload(req: {
    cookies?: Record<string, string | undefined>;
    headers: Record<string, string | string[] | undefined>;
  }): Promise<AccessPayload | null> {
    let token: string | undefined;
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      token = authHeader.slice("Bearer ".length);
    }
    if (!token && req.cookies?.[COOKIE_ACCESS]) {
      token = req.cookies[COOKIE_ACCESS];
    }
    if (!token) return null;
    try {
      const payload = await this.jwt.verifyAsync<AccessPayload>(token);
      if (typeof payload.sub !== "string" || typeof payload.sid !== "string") return null;
      return payload;
    } catch {
      return null;
    }
  }
}
