import { Injectable } from "@nestjs/common";
import { withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";

function monthBounds(fromISO?: string, toISO?: string): { from: Date; to: Date } {
  const toDate = toISO ? new Date(toISO) : new Date();
  const fromDate = fromISO ? new Date(fromISO) : new Date(toDate.getTime() - 30 * 24 * 3600 * 1000);
  return { from: fromDate, to: toDate };
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly tenant: TenantPrismaService) {}

  /** All metrics are aggregated from persisted records — never fabricated. */
  async overview(orgId: string, fromISO?: string, toISO?: string) {
    const { from, to } = monthBounds(fromISO, toISO);
    return withTenant(this.tenant, orgId, async (tx) => {
      const [leadTotal, leadQualified, scoreAgg, messagesSent, replies, positiveReplies, unsubscribes, callsInitiated, callsConnected, meetings, dealsOpen, dealsWon, dealsLost, agentExecs, agentOk] = await Promise.all([
        tx.lead.count({ where: { organisationId: orgId, createdAt: { gte: from, lte: to } } }),
        tx.lead.count({ where: { organisationId: orgId, qualifiedAt: { gte: from, lte: to } } }),
        tx.lead.aggregate({ where: { organisationId: orgId, score: { not: null } }, _avg: { score: true } }),
        tx.conversationMessage.count({ where: { organisationId: orgId, direction: "OUTBOUND", createdAt: { gte: from, lte: to } } }),
        tx.conversationMessage.count({ where: { organisationId: orgId, direction: "INBOUND", createdAt: { gte: from, lte: to } } }),
        tx.conversationMessage.count({ where: { organisationId: orgId, direction: "INBOUND", classification: { in: ["INTERESTED", "MEETING_REQUESTED"] }, createdAt: { gte: from, lte: to } } }),
        tx.conversationMessage.count({ where: { organisationId: orgId, direction: "INBOUND", classification: "UNSUBSCRIBE", createdAt: { gte: from, lte: to } } }),
        tx.voiceCall.count({ where: { organisationId: orgId, createdAt: { gte: from, lte: to } } }),
        tx.voiceCall.count({ where: { organisationId: orgId, status: "COMPLETED", createdAt: { gte: from, lte: to } } }),
        tx.meeting.count({ where: { organisationId: orgId, createdAt: { gte: from, lte: to } } }),
        tx.deal.aggregate({ where: { organisationId: orgId, status: "OPEN" }, _sum: { value: true }, _count: { _all: true } }),
        tx.deal.aggregate({ where: { organisationId: orgId, status: "WON", closedAt: { gte: from, lte: to } }, _sum: { value: true }, _count: { _all: true } }),
        tx.deal.count({ where: { organisationId: orgId, status: "LOST", closedAt: { gte: from, lte: to } } }),
        tx.agentExecution.count({ where: { organisationId: orgId, startedAt: { gte: from, lte: to } } }),
        tx.agentExecution.count({ where: { organisationId: orgId, status: "SUCCEEDED", startedAt: { gte: from, lte: to } } }),
      ]);

      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        leads: {
          total: leadTotal,
          qualified: leadQualified,
          avgScore: scoreAgg._avg.score ? Math.round(scoreAgg._avg.score) : null,
        },
        outreach: {
          sent: messagesSent,
          replies,
          positiveReplies,
          unsubscribes,
          replyRate: messagesSent ? Math.round((replies / messagesSent) * 1000) / 10 : null,
        },
        calls: {
          initiated: callsInitiated,
          connected: callsConnected,
          connectionRate: callsInitiated ? Math.round((callsConnected / callsInitiated) * 1000) / 10 : null,
          meetingsBooked: meetings,
        },
        pipeline: {
          // Currency figures are actual recorded deal values (not projections).
          openValue: dealsOpen._sum.value ?? 0,
          openCount: dealsOpen._count._all,
          wonValue: dealsWon._sum.value ?? 0,
          wonCount: dealsWon._count._all,
          lostCount: dealsLost,
        },
        agents: {
          executions: agentExecs,
          successRate: agentExecs ? Math.round((agentOk / agentExecs) * 1000) / 10 : null,
        },
        funnel: [
          { stage: "Leads", count: leadTotal },
          { stage: "Qualified", count: leadQualified },
          { stage: "Messages sent", count: messagesSent },
          { stage: "Replies", count: replies },
          { stage: "Calls", count: callsInitiated },
          { stage: "Meetings", count: meetings },
        ],
      };
    });
  }

  async timeseries(orgId: string, metric: "leads" | "messages" | "calls", fromISO?: string, toISO?: string) {
    const { from, to } = monthBounds(fromISO, toISO);
    return withTenant(this.tenant, orgId, async (tx) => {
      let rows: { day: Date; value: bigint }[];
      if (metric === "leads") {
        rows = await tx.$queryRaw`
          SELECT date_trunc('day', created_at) AS day, COUNT(*)::bigint AS value
          FROM leads WHERE organisation_id = ${orgId}::uuid AND created_at >= ${from} AND created_at <= ${to}
          GROUP BY 1 ORDER BY 1`;
      } else if (metric === "messages") {
        rows = await tx.$queryRaw`
          SELECT date_trunc('day', created_at) AS day, COUNT(*)::bigint AS value
          FROM conversation_messages WHERE organisation_id = ${orgId}::uuid AND direction = 'OUTBOUND' AND created_at >= ${from} AND created_at <= ${to}
          GROUP BY 1 ORDER BY 1`;
      } else {
        rows = await tx.$queryRaw`
          SELECT date_trunc('day', created_at) AS day, COUNT(*)::bigint AS value
          FROM voice_calls WHERE organisation_id = ${orgId}::uuid AND created_at >= ${from} AND created_at <= ${to}
          GROUP BY 1 ORDER BY 1`;
      }
      return {
        metric,
        points: rows.map((r) => ({ date: new Date(r.day).toISOString().slice(0, 10), value: Number(r.value) })),
      };
    });
  }
}
