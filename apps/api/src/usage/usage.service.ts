import { ForbiddenException, Injectable } from "@nestjs/common";
import { withTenant } from "@platform/db";
import { UsageMetric } from "@platform/db";
import { PLAN_LIMITS, UsageMetricName } from "@platform/config";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";

function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

const METRIC_ENUM: Record<UsageMetricName, UsageMetric> = {
  leads: "LEADS_IMPORTED",
  messages: "MESSAGES_SENT",
  calls: "CALLS_MADE",
  agent_executions: "AGENT_EXECUTIONS",
};

const LIMIT_KEY: Record<UsageMetricName, "leads" | "messages" | "calls" | "agentExecutions"> = {
  leads: "leads",
  messages: "messages",
  calls: "calls",
  agent_executions: "agentExecutions",
};

@Injectable()
export class UsageService {
  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
  ) {}

  /** Records usage against the current monthly period (RLS-scoped). */
  async record(orgId: string, metric: UsageMetricName, amount = 1, _metadata?: Record<string, unknown>): Promise<void> {
    await withTenant(this.tenant, orgId, (tx) =>
      tx.usageRecord.create({
        data: {
          organisationId: orgId,
          metric: METRIC_ENUM[metric],
          amount,
          periodStart: monthStart(),
        },
      }),
    );
  }

  /** Sum of a metric for the current period. */
  async currentUsage(orgId: string, metric: UsageMetricName): Promise<number> {
    return withTenant(this.tenant, orgId, (tx) =>
      tx.usageRecord
        .aggregate({
          where: { metric: METRIC_ENUM[metric], periodStart: { gte: monthStart() } },
          _sum: { amount: true },
        })
        .then((r) => r._sum.amount ?? 0),
    );
  }

  /** Throws 403 with code `plan_limit_exceeded` when the monthly limit is hit.
   *  All limits are enforced here — never in the UI alone (AGENTS.md). */
  async enforceLimit(orgId: string, metric: UsageMetricName, increment = 1): Promise<void> {
    const subscription = await this.platform.subscription.findFirst({
      where: { organisationId: orgId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    });
    const plan = (subscription?.plan ?? "FREE") as keyof typeof PLAN_LIMITS;
    const limit = PLAN_LIMITS[plan][LIMIT_KEY[metric]];
    const used = await this.currentUsage(orgId, metric);
    if (used + increment > limit) {
      throw new ForbiddenException(
        `Monthly ${metric} limit reached for the ${plan} plan (${used}/${limit}). Upgrade to continue.`,
      );
    }
  }

  /** Snapshot for the billing UI. */
  async usageSnapshot(orgId: string): Promise<{ plan: string; usage: { metric: UsageMetricName; used: number; limit: number }[] }> {
    const subscription = await this.platform.subscription.findFirst({
      where: { organisationId: orgId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    });
    const plan = (subscription?.plan ?? "FREE") as keyof typeof PLAN_LIMITS;
    const metrics: UsageMetricName[] = ["leads", "messages", "calls", "agent_executions"];
    const usage = await Promise.all(
      metrics.map(async (metric) => ({
        metric,
        used: await this.currentUsage(orgId, metric),
        limit: PLAN_LIMITS[plan][LIMIT_KEY[metric]],
      })),
    );
    return { plan, usage };
  }
}
