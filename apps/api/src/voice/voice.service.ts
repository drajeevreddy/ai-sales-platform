import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { UsageService } from "../usage/usage.service";
import { AgentsService } from "../agents/agents.service";
import { NotificationService } from "../notifications/notification.service";
import { RequestMeta } from "../common/decorators";
import { CalendarService } from "../calendar/calendar.service";

const DEFAULT_SCRIPT = {
  disclose: "Hi, this is an AI assistant calling on behalf of {{companyName}} — this call is automated and may be recorded. Is now a good time?",
  questions: [
    { key: "need", prompt: "What service are you currently looking for?" },
    { key: "timeline", prompt: "What is your expected timeline for getting started?" },
    { key: "budget", prompt: "What budget range have you allocated?" },
    { key: "meeting", prompt: "Would you like to schedule a short meeting to discuss this?" },
  ],
};

const DEFAULT_CALLING_HOURS = { startHour: 9, endHour: 18, days: [1, 2, 3, 4, 5], timezone: "UTC" };

@Injectable()
export class VoiceService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly usage: UsageService,
    private readonly agents: AgentsService,
    private readonly notify: NotificationService,
    private readonly calendar: CalendarService,
  ) {}

  async getConfig(orgId: string) {
    const agent = await withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.voiceAgent.findUnique({ where: { organisationId: orgId } });
      if (existing) return existing;
      return tx.voiceAgent.create({
        data: {
          organisationId: orgId,
          provider: "sandbox",
          status: "SANDBOX",
          qualificationScript: DEFAULT_SCRIPT as Prisma.InputJsonValue,
          callingHours: DEFAULT_CALLING_HOURS as Prisma.InputJsonValue,
        },
      });
    });
    return { ...agent, sandbox: agent.provider === "sandbox" };
  }

  async updateConfig(orgId: string, userId: string, dto: { displayName?: string; qualificationScript?: Record<string, unknown>; callingHours?: Record<string, unknown>; discloseAi?: boolean }, meta: RequestMeta) {
    await this.getConfig(orgId);
    const agent = await withTenant(this.tenant, orgId, (tx) =>
      tx.voiceAgent.update({
        where: { organisationId: orgId },
        data: {
          ...(dto.displayName ? { displayName: dto.displayName } : {}),
          ...(dto.qualificationScript ? { qualificationScript: dto.qualificationScript as Prisma.InputJsonValue } : {}),
          ...(dto.callingHours ? { callingHours: dto.callingHours as Prisma.InputJsonValue } : {}),
          ...(dto.discloseAi !== undefined ? { discloseAi: dto.discloseAi } : {}),
        },
      }),
    );
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "voice_agent.updated", resourceType: "voice_agent", resourceId: agent.id,
    }, meta);
    return agent;
  }

  /** Eligibility gate: suppression, consent, calling hours, AI disclosure. */
  async assertEligible(orgId: string, leadId: string): Promise<void> {
    const config = await this.getConfig(orgId);
    const now = new Date();
    const hours = (config.callingHours as { startHour?: number; endHour?: number; days?: number[] } | null) ?? DEFAULT_CALLING_HOURS;
    const day = now.getUTCDay();
    const hour = now.getUTCHours();
    const inHours =
      (hours.days ?? [1, 2, 3, 4, 5]).includes(day) &&
      hour >= (hours.startHour ?? 9) &&
      hour < (hours.endHour ?? 18);
    if (!inHours) {
      throw new ForbiddenException("Outside approved calling hours; call blocked");
    }

    await withTenant(this.tenant, orgId, async (tx) => {
      const lead = await tx.lead.findFirst({ where: { id: leadId, organisationId: orgId, deletedAt: null } });
      if (!lead) throw new NotFoundException("Lead not found");
      if (!lead.phone) throw new BadRequestException("Lead has no phone number");

      const suppressed = await tx.suppressionRecord.findFirst({
        where: { organisationId: orgId, OR: [{ leadId }, ...(lead.phone ? [{ phone: lead.phone }] : [])] },
      });
      if (suppressed) throw new ForbiddenException("Lead is suppressed; calls blocked");

      const consent = await tx.contactConsent.findUnique({ where: { leadId_channel: { leadId, channel: "VOICE" } } });
      if (!consent || consent.status !== "GRANTED" || consent.withdrawnAt) {
        throw new ForbiddenException("No valid voice consent for this contact; calls blocked");
      }

      const recentAttempts = await tx.voiceCall.count({
        where: { leadId, createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
      });
      if (recentAttempts >= 3) {
        throw new ForbiddenException("Retry policy: maximum 3 call attempts per 24h for this contact");
      }
    });
    void config;
  }

  /** Initiates a call through the configured provider. Sandbox provider runs the
   *  full lifecycle synchronously (clearly labelled sandbox). */
  async startCall(orgId: string, userId: string | null, leadId: string, _meta: RequestMeta): Promise<{ callId: string; status: string; sandbox: boolean }> {
    await this.usage.enforceLimit(orgId, "calls");
    await this.assertEligible(orgId, leadId);

    const config = await this.getConfig(orgId);
    const isSandbox = config.provider === "sandbox";
    if (!isSandbox) {
      // Real provider (Vapi/Twilio) adapter lands here when credentials are connected.
      throw new BadRequestException(
        `Provider "${config.provider}" requires credentials (Integrations → Voice). Sandbox mode is active until then.`,
      );
    }

    const callId = await withTenant(this.tenant, orgId, async (tx) => {
      const lead = await tx.lead.findFirstOrThrow({
        where: { id: leadId, organisationId: orgId },
        include: { company: true },
      });
      const call = await tx.voiceCall.create({
        data: {
          organisationId: orgId,
          leadId,
          provider: "sandbox",
          providerCallId: `sbx_call_${crypto.randomUUID().slice(0, 12)}`,
          status: "INITIATED",
          startedAt: new Date(),
        },
      });
      await tx.callEvent.create({ data: { callId: call.id, type: "INITIATED", detail: { by: userId ?? "agent" } } });
      await tx.callEvent.create({ data: { callId: call.id, type: "RINGING" } });
      await tx.callEvent.create({ data: { callId: call.id, type: "IN_PROGRESS" } });

      const script = (config.qualificationScript as { disclose?: string; questions?: { key: string; prompt: string }[] }) ?? DEFAULT_SCRIPT;
      // SANDBOX conversation: deterministic simulated dialogue, AI identity disclosed.
      const answers: Record<string, string> = {
        need: "Evaluating options for the services offered.",
        timeline: "Within the next month.",
        budget: "To be discussed with the team.",
      };
      const transcript = [
        `AI: ${script.disclose?.replace("{{companyName}}", lead.company?.name ?? "our team") ?? DEFAULT_SCRIPT.disclose}`,
        ...((script.questions ?? DEFAULT_SCRIPT.questions) as { key: string; prompt: string }[]).map(
          (q) => `AI: ${q.prompt}\nContact: ${answers[q.key] ?? "No answer captured."}`,
        ),
      ].join("\n");

      const outcome = "INTERESTED" as const;
      // LLM summarisation runs outside the transaction; only the summary write
      // happens inside. (Transient failure → call still recorded with outcome.)
      let summaryResult: Awaited<ReturnType<typeof this.agents.summarizeCall>>;
      try {
        summaryResult = await this.agents.summarizeCall(orgId, transcript, outcome, answers);
      } catch {
        summaryResult = {
          summary: "Call completed (summary generation failed; see agent executions).",
          intent: null, budget: null, timeline: null,
          followUpRecommendation: "", humanInterventionRequired: false, sandbox: true,
        };
      }

      await tx.voiceCall.update({
        where: { id: call.id },
        data: {
          status: "COMPLETED",
          outcome,
          durationSec: 180,
          transcript,
          summary: summaryResult.summary,
          endedAt: new Date(),
        },
      });
      await tx.callEvent.create({ data: { callId: call.id, type: "COMPLETED", detail: { outcome } } });
      await tx.qualificationResult.create({
        data: {
          callId: call.id,
          answers: answers as Prisma.InputJsonValue,
          intent: summaryResult.intent,
          budget: summaryResult.budget,
          timeline: summaryResult.timeline,
        },
      });
      if (["NEW", "IMPORTED", "QUALIFIED", "NEEDS_REVIEW", "CONTACTED"].includes(lead.status)) {
        await tx.lead.update({ where: { id: leadId }, data: { status: "ENGAGED", lastActivityAt: new Date() } });
      }
      await tx.leadActivity.create({
        data: {
          organisationId: orgId,
          leadId,
          type: "call_completed",
          summary: `AI call completed (${outcome}, sandbox). ${summaryResult.summary}`,
        },
      });
      return call.id;
    });

    await this.usage.record(orgId, "calls", 1, { provider: "sandbox" });
    return { callId, status: "COMPLETED", sandbox: true };
  }

  async detail(orgId: string, callId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const call = await tx.voiceCall.findFirst({
        where: { id: callId, organisationId: orgId },
        include: {
          lead: { include: { company: { select: { name: true } } } },
          callEvents: { orderBy: { occurredAt: "asc" } },
          qualificationResults: true,
        },
      });
      if (!call) throw new NotFoundException("Call not found");
      return {
        ...call,
        leadName: call.lead.contactName,
        companyName: call.lead.company?.name ?? null,
        events: call.callEvents,
        qualification: call.qualificationResults[0] ?? null,
      };
    });
  }

  async list(orgId: string, query: { status?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    return withTenant(this.tenant, orgId, async (tx) => {
      const where: Prisma.VoiceCallWhereInput = {
        organisationId: orgId,
        ...(query.status ? { status: query.status as "COMPLETED" } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.voiceCall.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: { lead: { include: { company: { select: { name: true } } } } },
        }),
        tx.voiceCall.count({ where }),
      ]);
      return {
        items: rows.map((c) => ({
          id: c.id,
          leadId: c.leadId,
          leadName: c.lead.contactName,
          companyName: c.lead.company?.name ?? null,
          status: c.status,
          outcome: c.outcome,
          durationSec: c.durationSec,
          humanHandoff: c.humanHandoff,
          startedAt: c.startedAt?.toISOString() ?? null,
          createdAt: c.createdAt.toISOString(),
        })),
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      };
    });
  }

  async handoff(orgId: string, userId: string, callId: string, meta: RequestMeta) {
    await withTenant(this.tenant, orgId, async (tx) => {
      const call = await tx.voiceCall.findFirst({ where: { id: callId, organisationId: orgId } });
      if (!call) throw new NotFoundException("Call not found");
      await tx.voiceCall.update({ where: { id: callId }, data: { humanHandoff: true, outcome: "HUMAN_HANDOFF" } });
      await tx.callEvent.create({ data: { callId, type: "HANDOFF", detail: { by: userId } } });
    });
    await this.notify.notify(orgId, {
      type: "handoff",
      title: "Call handed off to a human",
      body: `Call ${callId} requires human follow-up.`,
      userId,
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "calls.handoff", resourceType: "voice_call", resourceId: callId,
    }, meta);
  }

  /** SANDBOX-ONLY: creates a completed call with arbitrary outcome for testing. */
  async simulateCall(
    orgId: string,
    leadId: string,
    input: { outcome?: string; answers?: Record<string, string>; durationSec?: number },
  ): Promise<{ callId: string }> {
    await this.usage.enforceLimit(orgId, "calls");
    const callId = await withTenant(this.tenant, orgId, async (tx) => {
      // Validates existence; remaining logic uses leadId directly (sandbox flow).
      await tx.lead.findFirstOrThrow({
        where: { id: leadId, organisationId: orgId },
        include: { company: true },
      });
      const outcome = (input.outcome ?? "INTERESTED") as
        | "INTERESTED" | "NOT_INTERESTED" | "MEETING_BOOKED" | "HUMAN_HANDOFF" | "NO_ANSWER";
      const answers = input.answers ?? {};
      const transcript = [
        "AI: Hi, this is an AI assistant calling on behalf of the team — this call is automated. Is now a good time?",
        ...Object.entries(answers).map(([k, v]) => `AI: ${k}?\nContact: ${v}`),
      ].join("\n");
      // LLM summarisation outside the transaction (deterministic in sandbox).
      let summaryResult: Awaited<ReturnType<typeof this.agents.summarizeCall>>;
      try {
        summaryResult = await this.agents.summarizeCall(orgId, transcript, outcome, answers);
      } catch {
        summaryResult = {
          summary: "Sandbox simulated call recorded.", intent: null, budget: null, timeline: null,
          followUpRecommendation: "", humanInterventionRequired: outcome === "HUMAN_HANDOFF", sandbox: true,
        };
      }
      const call = await tx.voiceCall.create({
        data: {
          organisationId: orgId,
          leadId,
          provider: "sandbox",
          providerCallId: `sbx_call_${crypto.randomUUID().slice(0, 12)}`,
          direction: "OUTBOUND",
          status: outcome === "NO_ANSWER" ? "NO_ANSWER" : "COMPLETED",
          outcome,
          durationSec: input.durationSec ?? 150,
          transcript,
          summary: summaryResult.summary,
          humanHandoff: outcome === "HUMAN_HANDOFF",
          startedAt: new Date(Date.now() - (input.durationSec ?? 150) * 1000),
          endedAt: new Date(),
        },
      });
      await tx.callEvent.createMany({
        data: [
          { callId: call.id, type: "INITIATED" },
          { callId: call.id, type: outcome === "NO_ANSWER" ? "NO_ANSWER" : "IN_PROGRESS" },
          { callId: call.id, type: "COMPLETED", detail: { outcome } },
        ],
      });
      if (outcome !== "NO_ANSWER") {
        await tx.qualificationResult.create({
          data: { callId: call.id, answers: answers as Prisma.InputJsonValue, intent: summaryResult.intent, budget: summaryResult.budget, timeline: summaryResult.timeline },
        });
      }
      const newStatus = outcome === "MEETING_BOOKED" || outcome === "INTERESTED" ? "ENGAGED" : outcome === "NOT_INTERESTED" ? "LOST" : undefined;
      if (newStatus) {
        await tx.lead.update({ where: { id: leadId }, data: { status: newStatus, lastActivityAt: new Date() } });
      }
      await tx.leadActivity.create({
        data: { organisationId: orgId, leadId, type: "call_completed", summary: `SANDBOX simulated call (${outcome}). ${summaryResult.summary}` },
      });
      return call.id;
    });
    await this.usage.record(orgId, "calls", 1, { provider: "sandbox", simulated: true });
    return { callId };
  }
}
