import { Injectable, NestMiddleware, Logger } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { MetricsService } from "./metrics.service";

/**
 * Request correlation + access logging + RED metrics.
 *
 * Every request gets an `x-request-id` (inbound value is honoured so a proxy or
 * load balancer can propagate one). The same id is attached to error responses
 * by HttpExceptionFilter, so a user-reported error can be traced to a log line.
 */
@Injectable()
export class TelemetryMiddleware implements NestMiddleware {
  private readonly logger = new Logger("http");

  constructor(private readonly metrics: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const inbound = req.headers["x-request-id"];
    const requestId = (Array.isArray(inbound) ? inbound[0] : inbound) || randomUUID();
    req.requestId = requestId;
    res.setHeader("x-request-id", requestId);

    const startedAt = process.hrtime.bigint();
    res.on("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      const route = (req.route?.path as string | undefined) ?? "unmatched";
      this.metrics.observeHttp(route, req.method, res.statusCode, durationMs);
      this.metrics.increment("http_requests_total", {
        route,
        method: req.method,
        status: String(res.statusCode),
      });
      if (req.path === "/api/v1/metrics" || req.path === "/api/v1/health") return;
      const line = {
        level: res.statusCode >= 500 ? "error" : "info",
        msg: "request",
        requestId,
        method: req.method,
        path: req.originalUrl.split("?")[0],
        route,
        status: res.statusCode,
        durationMs: Math.round(durationMs),
        userId: (req.user as { id?: string } | undefined)?.id,
        orgId: (req.membership as { organisationId?: string } | undefined)?.organisationId,
        ip: req.ip,
      };
      if (res.statusCode >= 500) this.logger.error(JSON.stringify(line));
      else this.logger.log(JSON.stringify(line));
    });

    next();
  }
}
