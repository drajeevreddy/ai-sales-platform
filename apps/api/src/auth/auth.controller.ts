import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { LoginDto, RegisterDto, RefreshDto } from "./auth.dto";
import { TokenService } from "./token.service";
import {
  CurrentUser,
  Public,
  extractRequestMeta,
} from "../common/decorators";
import {
  COOKIE_ACCESS,
  COOKIE_REFRESH,
  type AuthenticatedUser,
  type AuthedRequest,
} from "../common/request-context";
import { ConfigService } from "@nestjs/config";
import { AppEnv } from "../config/env";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  private isSecure(): boolean {
    return this.config.get("NODE_ENV", { infer: true }) === "production";
  }

  private setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
    const accessTtl = this.config.get("ACCESS_TOKEN_TTL_SECONDS", { infer: true });
    const refreshTtl = this.config.get("REFRESH_TOKEN_TTL_SECONDS", { infer: true });
    const secure = this.isSecure();
    // Access token must reach every API route; refresh token only the auth paths.
    res.cookie(COOKIE_ACCESS, accessToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: accessTtl * 1000,
    });
    res.cookie(COOKIE_REFRESH, refreshToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/api/v1/auth",
      maxAge: refreshTtl * 1000,
    });
  }

  private clearAuthCookies(res: Response): void {
    res.clearCookie(COOKIE_ACCESS, { path: "/" });
    res.clearCookie(COOKIE_REFRESH, { path: "/api/v1/auth" });
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post("register")
  @ApiOperation({ summary: "Register a user (optionally creating their first organisation)" })
  async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const meta = extractRequestMeta(req);
    const result = await this.auth.register(dto, meta);
    this.setAuthCookies(res, result.accessToken, result.refreshToken);
    return { data: { user: result.user, accessToken: result.accessToken } };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post("login")
  @ApiOperation({ summary: "Authenticate and start a session" })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, extractRequestMeta(req));
    this.setAuthCookies(res, result.accessToken, result.refreshToken);
    return { data: { user: result.user, accessToken: result.accessToken } };
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(200)
  @Post("refresh")
  @ApiOperation({ summary: "Rotate the refresh token and issue a new access token" })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = req.cookies?.[COOKIE_REFRESH] ?? dto.refreshToken;
    if (!raw) {
      res.clearCookie(COOKIE_REFRESH, { path: "/api/v1/auth" });
      throw new UnauthorizedException("Missing refresh token");
    }
    const result = await this.auth.refresh(raw, extractRequestMeta(req));
    this.setAuthCookies(res, result.accessToken, result.refreshToken);
    return { data: { user: result.user, accessToken: result.accessToken } };
  }

  @HttpCode(200)
  @Post("logout")
  @ApiOperation({ summary: "Revoke the current session" })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(req.sessionId, user.id, extractRequestMeta(req));
    this.clearAuthCookies(res);
    return { data: { success: true } };
  }

  @Get("me")
  @ApiOperation({ summary: "Current user and organisation memberships" })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.auth.me(user.id) };
  }
}
