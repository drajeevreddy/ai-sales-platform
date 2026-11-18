import { Controller, Get, Headers, NotFoundException, Query, Res, UnauthorizedException } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { timingSafeEqual } from "node:crypto";
import { Public } from "../common/decorators";
import { MetricsService } from "./metrics.service";

/**
 * Prometheus scrape endpoint.
 *
 * Security model: when METRICS_TOKEN is set, the token must be supplied as
 * `Authorization: Bearer <token>` or `?token=`. When it is not set the endpoint
 * is only served outside production (and returns 404 in production) so that an
 * unconfigured deployment never leaks route-level telemetry publicly.
 */
@ApiTags("telemetry")
@Controller("metrics")
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Prometheus metrics (token-gated in production)" })
  scrape(
    @Res({ passthrough: true }) res: Response,
    @Headers("authorization") authorization?: string,
    @Query("token") queryToken?: string,
  ): string {
    const expected = process.env.METRICS_TOKEN;
    if (expected) {
      const provided = authorization?.startsWith("Bearer ")
        ? authorization.slice(7)
        : queryToken;
      if (!provided || !safeEqual(provided, expected)) {
        throw new UnauthorizedException("Invalid metrics token");
      }
    } else if (process.env.NODE_ENV === "production") {
      throw new NotFoundException();
    }
    res.type("text/plain; version=0.0.4; charset=utf-8");
    return this.metrics.render();
  }
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
