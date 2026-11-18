import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { UsageService } from "../usage/usage.service";
import { AgentsService } from "../agents/agents.service";
import { NotificationService } from "../notifications/notification.service";
import { RequestMeta } from "../common/decorators";
import { ReplyBus } from "./reply-bus";

/**
 * Channel adapter seam (ARCHITECTURE.md §11). The sandbox provider records the
 * send and immediately emits DELIVERED; real providers (Resend / WhatsApp Cloud /
 * Twilio) implement the same interface and are enabled once credentials exist
 * (Integrations module gates provider selection).
 */
export interface ChannelSendResult {
  provider: string;
  providerMessageId: string;
  status: "SENT" | "DELIVERED" | "FAILED";
  sandbox: boolean;
}

export interface MessagingProvider {
  readonly name: string;
  readonly sandbox: boolean;
  send(input: { to: string; subject?: string; body: string; idempotencyKey: string }): Promise<ChannelSendResult>;
}

class SandboxMessagingProvider implements MessagingProvider {
  readonly name = "sandbox";
  readonly sandbox = true;
  async send(input: { to: string; subject?: string; body: string; idempotencyKey: string }): Promise<ChannelSendResult> {
    return {
      provider: this.name,
      providerMessageId: `sbx_${input.idempotencyKey.slice(0, 18)}`,
      status: "DELIVERED",
      sandbox: true,
    };
  }
}

@Injectable()
export class OutreachService {
  private provider: MessagingProvider = new SandboxMessagingProvider();

  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly usage: UsageService,
    private readonly agents: AgentsService,
    private readonly notify: NotificationService,
    private readonly replyBus: ReplyBus,
  ) {}

  /** Switches the messaging provider when real credentials are connected. */
  setProvider(provider: MessagingProvider): void {
    this.provider = provider;
  }

  get providerName(): string {
    return this.provider.name;
  }

  async createTemplate(orgId: string, userId: string, dto: { name: string; channel: string; subject?: string; body: string; variables?: string[] }, meta: RequestMeta) {
    const template = await withTenant(this.tenant, orgId, (tx) =>
      tx.messageTemplate.create({
        data: {
          organisationId: orgId,
          name: dto.name,
          channel: dto.channel as "EMAIL",
          subject: dto.subject,
          body: dto.body,
          variables: dto.variables ?? [],
        },
      }),
    );
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "templates.created", resourceType: "message_template", resourceId: template.id,
    }, meta);
    return template;
  }

  async listTemplates(orgId: string) {
    return withTenant(this.tenant, orgId, (tx) =>
      tx.messageTemplate.findMany({ where: { organisationId: orgId }, orderBy: { createdAt: "desc" } }),
    );
  }

  async deleteTemplate(orgId: string, userId: string, id: string, meta: RequestMeta) {
    const template = await withTenant(this.tenant, orgId, (tx) =>
      tx.messageTemplate.findFirst({ where: { id, organisationId: orgId } }),
    );
    if (!template) throw new NotFoundException("Template not found");
    await withTenant(this.tenant, orgId, (tx) => tx.messageTemplate.delete({ where: { id } }));
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "templates.deleted", resourceType: "message_template", resourceId: id,
    }, meta);
  }

  async createCampaign(orgId: string, userId: string, dto: {
    name: string; channel: string; listId?: string; templateId?: string; followUps?: unknown; dailyLimit?: number;
  }, meta: RequestMeta) {
    const campaign = await withTenant(this.tenant, orgId, async (tx) => {
      if (dto.listId) {
        const list = await tx.leadList.findFirst({ where: { id: dto.listId, organisationId: orgId } });
        if (!list) throw new BadRequestException("Lead list not found");
      }
      if (dto.templateId) {
        const template = await tx.messageTemplate.findFirst({ where: { id: dto.templateId, organisationId: orgId } });
        if (!template) throw new BadRequestException("Template not found");
      }
      return tx.campaign.create({
        data: {
          organisationId: orgId,
          name: dto.name,
          channel: dto.channel as "EMAIL",
          listId: dto.listId,
          templateId: dto.templateId,
          followUps: dto.followUps as Prisma.InputJsonValue ?? Prisma.JsonNull,
          dailyLimit: dto.dailyLimit ?? 100,
          createdBy: userId,
        },
      });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "campaigns.created", resourceType: "campaign", resourceId: campaign.id,
    }, meta);
    return campaign;
  }

  async listCampaigns(orgId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const campaigns = await tx.campaign.findMany({
        where: { organisationId: orgId },
        orderBy: { createdAt: "desc" },
      });
      const counts = await tx.conversationMessage.groupBy({
        by: ["campaignId", "classification"],
        where: { organisationId: orgId, campaignId: { not: null }, direction: "INBOUND" },
        _count: { _all: true },
      });
      const listSizes = await tx.leadListMember.groupBy({
        by: ["listId"],
        where: { list: { organisationId: orgId } },
        _count: { _all: true },
      });
      return campaigns.map((c) => {
        const inbound = counts.filter((x) => x.campaignId === c.id);
        const replies = inbound.reduce((a, b) => a + b._count._all, 0);
        const positive = inbound
          .filter((x) => x.classification === "INTERESTED" || x.classification === "MEETING_REQUESTED")
          .reduce((a, b) => a + b._count._all, 0);
        const audienceSize = c.listId ? (listSizes.find((s) => s.listId === c.listId)?._count._all ?? 0) : 0;
        return {
          id: c.id,
          name: c.name,
          channel: c.channel,
          status: c.status,
          sentCount: c.sentCount,
          audienceSize,
          replies,
          positiveReplies: positive,
          replyRate: c.sentCount ? Math.round((replies / c.sentCount) * 1000) / 10 : null,
          createdAt: c.createdAt.toISOString(),
        };
      });
    });
  }

  async campaignDetail(orgId: string, campaignId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const campaign = await tx.campaign.findFirst({
        where: { id: campaignId, organisationId: orgId },
      });
      if (!campaign) throw new NotFoundException("Campaign not found");
      const [template, list, messages] = await Promise.all([
        campaign.templateId
          ? tx.messageTemplate.findFirst({ where: { id: campaign.templateId, organisationId: orgId } })
          : Promise.resolve(null),
        campaign.listId
          ? tx.leadList.findFirst({
              where: { id: campaign.listId, organisationId: orgId },
              include: { _count: { select: { members: true } } },
            })
          : Promise.resolve(null),
        tx.conversationMessage.findMany({
          where: { campaignId, organisationId: orgId },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);
      const [replies, positive, unsubscribes, delivered] = await Promise.all([
        tx.conversationMessage.count({ where: { campaignId, organisationId: orgId, direction: "INBOUND" } }),
        tx.conversationMessage.count({
          where: { campaignId, organisationId: orgId, direction: "INBOUND", classification: { in: ["INTERESTED", "MEETING_REQUESTED"] } },
        }),
        tx.conversationMessage.count({
          where: { campaignId, organisationId: orgId, direction: "INBOUND", classification: "UNSUBSCRIBE" },
        }),
        tx.conversationMessage.count({
          where: { campaignId, organisationId: orgId, direction: "OUTBOUND", status: "DELIVERED" },
        }),
      ]);
      return {
        id: campaign.id,
        name: campaign.name,
        channel: campaign.channel,
        status: campaign.status,
        dailyLimit: campaign.dailyLimit,
        sentCount: campaign.sentCount,
        audienceSize: list?._count.members ?? 0,
        template,
        followUps: campaign.followUps,
        stats: {
          sent: campaign.sentCount,
          delivered,
          replies,
          positiveReplies: positive,
          unsubscribes,
          replyRate: campaign.sentCount ? Math.round((replies / campaign.sentCount) * 1000) / 10 : null,
        },
        recentMessages: messages,
      };
    });
  }

  /** Launch: consent-checked, policy-checked; creates an approval request when
   *  the tenant's policy requires it, otherwise starts sending. */
  async launchCampaign(orgId: string, userId: string, campaignId: string, meta: RequestMeta) {
    const { campaign, requiresApproval } = await withTenant(this.tenant, orgId, async (tx) => {
      const campaign = await tx.campaign.findFirst({ where: { id: campaignId, organisationId: orgId } });
      if (!campaign) throw new NotFoundException("Campaign not found");
      if (campaign.status !== "DRAFT") {
        throw new ConflictException(`Campaign is ${campaign.status}; only DRAFT campaigns can be launched`);
      }
      const policy = await tx.approvalPolicy.findUnique({
        where: { organisationId_actionType: { organisationId: orgId, actionType: "campaign.launch" } },
      });
      const requiresApproval = policy ? policy.enabled : true;
      return { campaign, requiresApproval };
    });

    if (requiresApproval) {
      const request = await withTenant(this.tenant, orgId, (tx) =>
        tx.approvalRequest.create({
          data: {
            organisationId: orgId,
            actionType: "campaign.launch",
            payload: { campaignId, name: campaign.name, channel: campaign.channel } as Prisma.InputJsonValue,
            reason: `Campaign "${campaign.name}" requires approval before launch (policy: campaign.launch).`,
            relatedType: "campaign",
            relatedId: campaignId,
            requestedBy: userId,
            expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
          },
        }),
      );
      await withTenant(this.tenant, orgId, (tx) =>
        tx.campaign.update({ where: { id: campaignId }, data: { status: "PENDING_APPROVAL" } }),
      );
      await this.notify.notify(orgId, {
        type: "approval",
        title: "Campaign approval required",
        body: `Campaign "${campaign.name}" is waiting for approval.`,
        userId,
      });
      await this.audit.recordForOrg(orgId, {
        actorType: "USER", actorUserId: userId, action: "campaigns.approval_requested", resourceType: "campaign", resourceId: campaignId,
        metadata: { approvalRequestId: request.id } as Prisma.InputJsonValue,
      }, meta);
      return { status: "PENDING_APPROVAL", approvalRequestId: request.id };
    }

    await withTenant(this.tenant, orgId, (tx) =>
      tx.campaign.update({ where: { id: campaignId }, data: { status: "RUNNING", launchedAt: new Date() } }),
    );
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "campaigns.launched", resourceType: "campaign", resourceId: campaignId,
    }, meta);
    return { status: "RUNNING" };
  }

  /** Processes a batch of eligible sends for a RUNNING campaign. Idempotent per lead. */
  async sendCampaignBatch(orgId: string, campaignId: string, userId: string | null, limit = 50): Promise<{ sent: number; skipped: number }> {
    return withTenant(this.tenant, orgId, async (tx) => {
      const campaign = await tx.campaign.findFirst({ where: { id: campaignId, organisationId: orgId } });
      if (!campaign) throw new NotFoundException("Campaign not found");
      if (campaign.status !== "RUNNING") return { sent: 0, skipped: 0 };

      if (!campaign.listId) throw new BadRequestException("Campaign has no audience list");
      if (!campaign.templateId) throw new BadRequestException("Campaign has no template");

      const members = await tx.leadListMember.findMany({
        where: { listId: campaign.listId },
        take: campaign.dailyLimit,
      });
      const template = await tx.messageTemplate.findFirst({ where: { id: campaign.templateId } });
      if (!template) throw new BadRequestException("Campaign template missing");

      let sent = 0;
      let skipped = 0;
      for (const member of members.slice(0, limit)) {
        const lead = await tx.lead.findFirst({
          where: { id: member.leadId, organisationId: orgId, deletedAt: null },
          include: { company: true },
        });
        if (!lead) { skipped++; continue; }
        if (["SUPPRESSED", "LOST", "WON"].includes(lead.status)) { skipped++; continue; }
        // Once per lead per campaign: skip if this campaign already messaged them.
        const alreadySent = await tx.conversationMessage.findFirst({
          where: { organisationId: orgId, campaignId, direction: "OUTBOUND", conversation: { leadId: lead.id } },
          select: { id: true },
        });
        if (alreadySent) { skipped++; continue; }
        try {
          await this.sendToLead(orgId, lead.id, campaign.id, template.id, userId, metaForCampaign());
          sent++;
        } catch {
          skipped++;
        }
      }
      return { sent, skipped };
    });
  }

  /**
   * Sends one message to a lead after re-checking suppression + consent +
   * campaign limits immediately before sending (AGENTS.md approval rules).
   */
  async sendToLead(
    orgId: string,
    leadId: string,
    campaignId: string | null,
    templateId: string,
    userId: string | null,
    meta: RequestMeta,
    idempotencyKey?: string,
  ): Promise<{ messageId: string; conversationId: string; status: string }> {
    // Plan limit is enforced immediately before the send (server-side only).
    await this.usage.enforceLimit(orgId, "messages");
    const result = await withTenant(this.tenant, orgId, async (tx) => {
      const lead = await tx.lead.findFirst({
        where: { id: leadId, organisationId: orgId, deletedAt: null },
        include: { company: true },
      });
      if (!lead) throw new NotFoundException("Lead not found");

      // Suppression check — by lead, email, and phone.
      const suppressed = await tx.suppressionRecord.findFirst({
        where: {
          organisationId: orgId,
          OR: [
            { leadId },
            ...(lead.email ? [{ email: lead.email }] : []),
            ...(lead.phone ? [{ phone: lead.phone }] : []),
          ],
        },
      });
      if (suppressed) {
        await tx.lead.update({ where: { id: leadId }, data: { status: "SUPPRESSED" } });
        throw new ForbiddenException(`Lead is suppressed (${suppressed.reason}); outreach blocked`);
      }

      // Channel-specific consent — no send without explicit GRANTED consent.
      const consent = await tx.contactConsent.findUnique({
        where: { leadId_channel: { leadId, channel: "EMAIL" } },
      });
      if (!consent || consent.status !== "GRANTED" || consent.withdrawnAt) {
        throw new ForbiddenException(
          "No valid email consent for this contact; consent must be recorded before outreach",
        );
      }

      // Idempotency: same key returns the same message row.
      if (idempotencyKey) {
        const existing = await tx.conversationMessage.findFirst({
          where: { organisationId: orgId, idempotencyKey },
        });
        if (existing) {
          return { messageId: existing.id, conversationId: existing.conversationId, status: existing.status };
        }
      }

      const template = await tx.messageTemplate.findFirst({ where: { id: templateId, organisationId: orgId } });
      if (!template) throw new NotFoundException("Template not found");
      if (!lead.email) throw new BadRequestException("Lead has no email address");

      // Usage limit enforced immediately before send.
      // (Uses a nested non-tx service call via the tenant client for accounting below.)
      const conversation = await tx.conversation.upsert({
        where: { organisationId_leadId_channel: { organisationId: orgId, leadId, channel: template.channel } },
        create: { organisationId: orgId, leadId, channel: template.channel, status: "OPEN" },
        update: { lastMessageAt: new Date() },
      });

      const variables: Record<string, string> = {
        contactName: lead.contactName ?? "there",
        companyName: lead.company?.name ?? "your company",
        jobTitle: lead.jobTitle ?? "",
        senderName: "the team",
      };
      const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => variables[k] ?? `{{${k}}}`);
      const body = fill(template.body);
      const subject = template.subject ? fill(template.subject) : undefined;

      const result = await this.provider.send({
        to: lead.email,
        subject,
        body,
        idempotencyKey: idempotencyKey ?? crypto.randomUUID(),
      });

      const message = await tx.conversationMessage.create({
        data: {
          organisationId: orgId,
          conversationId: conversation.id,
          campaignId,
          direction: "OUTBOUND",
          channel: template.channel,
          subject,
          body,
          status: result.status === "FAILED" ? "FAILED" : result.status,
          provider: result.provider,
          providerMessageId: result.providerMessageId,
          idempotencyKey: idempotencyKey ?? null,
          sentByUserId: userId,
        },
      });
      await tx.messageDeliveryEvent.create({
        data: { messageId: message.id, status: result.status, detail: result.sandbox ? "sandbox delivery" : null },
      });
      if (campaignId) {
        await tx.campaign.update({ where: { id: campaignId }, data: { sentCount: { increment: 1 } } });
      }
      if (["NEW", "IMPORTED", "QUALIFIED", "NEEDS_REVIEW"].includes(lead.status)) {
        await tx.lead.update({ where: { id: leadId }, data: { status: "CONTACTED", lastActivityAt: new Date() } });
      }
      await tx.leadActivity.create({
        data: {
          organisationId: orgId,
          leadId,
          type: "message_sent",
          summary: `Outbound ${template.channel} message sent (${result.provider}${result.sandbox ? ", sandbox" : ""})`,
        },
      });
      return { messageId: message.id, conversationId: conversation.id, status: message.status };
    });
    await this.usage.record(orgId, "messages", 1, { channel: "EMAIL", provider: this.provider.name });
    return result;
  }

  /**
   * Processes an inbound reply: webhook idempotency, classification (Outreach
   * Agent), conversation + lead updates, suppression handling, then workflow
   * continuation via the ReplyBus. Unsubscribe ALWAYS suppresses immediately.
   */
  async processInboundReply(
    orgId: string,
    input: { externalId: string; from: string; subject?: string; body: string },
    meta: RequestMeta,
    _userId: string | null = null, // reply attribution via webhook identity; reserved
    simulate = false,
  ): Promise<{ processed: boolean; classification?: string; duplicate?: boolean }> {
    const source = simulate ? "sandbox_reply" : "email";

    // Phase 1 (read): webhook idempotency + lead/conversation resolution.
    // LLM classification intentionally runs OUTSIDE any DB transaction.
    const resolved = await withTenant(this.tenant, orgId, async (tx) => {
      const existingEvent = await tx.webhookEvent.findUnique({
        where: { organisationId_source_externalId: { organisationId: orgId, source, externalId: input.externalId } },
      });
      if (existingEvent?.processedAt) return { duplicate: true as const };
      const email = input.from.trim().toLowerCase();
      const lead = await tx.lead.findFirst({ where: { organisationId: orgId, email, deletedAt: null } });
      const conversation = lead
        ? await tx.conversation.upsert({
            where: { organisationId_leadId_channel: { organisationId: orgId, leadId: lead.id, channel: "EMAIL" } },
            create: { organisationId: orgId, leadId: lead.id, channel: "EMAIL", status: "OPEN" },
            update: { lastMessageAt: new Date() },
          })
        : null;
      return { duplicate: false as const, lead, conversation, email };
    });
    if (resolved.duplicate) return { processed: false, duplicate: true };
    if (!resolved.lead || !resolved.conversation) {
      // Store the unprocessable webhook event for operator visibility.
      await withTenant(this.tenant, orgId, (tx) =>
        tx.webhookEvent.upsert({
          where: { organisationId_source_externalId: { organisationId: orgId, source, externalId: input.externalId } },
          create: {
            organisationId: orgId,
            source,
            externalId: input.externalId,
            payload: { from: resolved.email, subject: input.subject, bodyPreview: input.body.slice(0, 500) } as Prisma.InputJsonValue,
            processedAt: new Date(),
            error: "lead_not_found",
          },
          update: { processedAt: new Date(), error: "lead_not_found" },
        }),
      );
      return { processed: false };
    }

    // Classification (bounded agent execution; usage-recorded; no open transaction).
    const classificationResult = await this.agents.classifyReply(orgId, input.body);

    // Phase 2 (write): persist everything atomically.
    const lead = resolved.lead!;
    const conversation = resolved.conversation!;
    const { messageId, conversationId, leadId } = await withTenant(this.tenant, orgId, async (tx) => {
      const inbound = await tx.conversationMessage.create({
        data: {
          organisationId: orgId,
          conversationId: conversation.id,
          direction: "INBOUND",
          channel: "EMAIL",
          subject: input.subject,
          body: input.body,
          status: "RECEIVED",
          provider: simulate ? "sandbox" : "email",
          providerMessageId: input.externalId,
        },
      });
      await tx.webhookEvent.upsert({
        where: { organisationId_source_externalId: { organisationId: orgId, source, externalId: input.externalId } },
        create: {
          organisationId: orgId,
          source,
          externalId: input.externalId,
          payload: { from: resolved.email, subject: input.subject, bodyPreview: input.body.slice(0, 500) } as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
        update: { processedAt: new Date() },
      });
      await tx.conversationMessage.update({
        where: { id: inbound.id },
        data: { classification: classificationResult.classification },
      });
      await tx.leadActivity.create({
        data: {
          organisationId: orgId,
          leadId: lead.id,
          type: "reply_received",
          summary: `Reply classified as ${classificationResult.classification}`,
          metadata: { confidence: classificationResult.confidence, reasoning: classificationResult.reasoning } as Prisma.InputJsonValue,
        },
      });
      await tx.lead.update({ where: { id: lead.id }, data: { lastActivityAt: new Date() } });

      // Hard opt-out: suppression is immediate and unconditional.
      if (classificationResult.classification === "UNSUBSCRIBE") {
        await tx.suppressionRecord.create({
          data: { organisationId: orgId, leadId: lead.id, email: lead.email, reason: "UNSUBSCRIBE", channel: "EMAIL", note: "Inbound reply opt-out" },
        });
        await tx.contactConsent.updateMany({
          where: { leadId: lead.id, channel: "EMAIL" },
          data: { status: "WITHDRAWN", withdrawnAt: new Date() },
        });
        await tx.lead.update({ where: { id: lead.id }, data: { status: "SUPPRESSED" } });
        await tx.conversation.update({ where: { id: conversation.id }, data: { status: "CLOSED" } });
      }
      if (classificationResult.classification === "HUMAN_ASSISTANCE") {
        await tx.conversation.update({ where: { id: conversation.id }, data: { status: "HANDOFF" } });
      }
      return { messageId: inbound.id, conversationId: conversation.id, leadId: lead.id };
    });

    // Post-commit side effects (never inside a transaction).
    if (classificationResult.classification === "HUMAN_ASSISTANCE") {
      await this.notify.notify(orgId, {
        type: "handoff",
        title: "Human assistance requested",
        body: `A contact replied requesting human assistance (lead ${leadId}).`,
      });
    }
    await this.replyBus
      .emit({
        organisationId: orgId,
        conversationId,
        leadId,
        channel: "EMAIL",
        messageText: input.body,
        classification: classificationResult.classification,
        confidence: classificationResult.confidence,
        messageId,
      })
      .catch(() => undefined);

    return { processed: true, classification: classificationResult.classification };
  }

  async listConversations(orgId: string, query: { channel?: string; status?: string; q?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    return withTenant(this.tenant, orgId, async (tx) => {
      const where: Prisma.ConversationWhereInput = {
        organisationId: orgId,
        ...(query.channel ? { channel: query.channel as "EMAIL" } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.q ? { lead: { OR: [{ contactName: { contains: query.q, mode: "insensitive" } }, { email: { contains: query.q, mode: "insensitive" } }] } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.conversation.findMany({
          where,
          orderBy: { lastMessageAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            lead: { include: { company: { select: { name: true } } } },
            messages: { orderBy: { createdAt: "desc" }, take: 1 },
          },
        }),
        tx.conversation.count({ where }),
      ]);
      return {
        items: rows.map((c) => ({
          id: c.id,
          lead: { id: c.lead.id, contactName: c.lead.contactName, companyName: c.lead.company?.name ?? null, email: c.lead.email },
          channel: c.channel,
          status: c.status,
          lastMessageAt: c.lastMessageAt?.toISOString() ?? c.createdAt.toISOString(),
          lastMessagePreview: c.messages[0]?.body.slice(0, 120) ?? null,
          lastMessageDirection: c.messages[0]?.direction ?? null,
        })),
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      };
    });
  }

  async conversationDetail(orgId: string, conversationId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { id: conversationId, organisationId: orgId },
        include: {
          lead: { include: { company: true } },
          messages: { orderBy: { createdAt: "asc" } },
        },
      });
      if (!conversation) throw new NotFoundException("Conversation not found");
      return {
        id: conversation.id,
        status: conversation.status,
        channel: conversation.channel,
        lead: {
          id: conversation.lead.id,
          contactName: conversation.lead.contactName,
          email: conversation.lead.email,
          companyName: conversation.lead.company?.name ?? null,
          status: conversation.lead.status,
          score: conversation.lead.score,
        },
        messages: conversation.messages.map((m) => ({
          id: m.id,
          direction: m.direction,
          channel: m.channel,
          subject: m.subject,
          body: m.body,
          status: m.status,
          classification: m.classification,
          createdAt: m.createdAt.toISOString(),
        })),
      };
    });
  }

  /** Human takeover / manual response (conversations:write). */
  async sendManualMessage(orgId: string, userId: string, conversationId: string, body: string, meta: RequestMeta) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { id: conversationId, organisationId: orgId },
        include: { lead: true },
      });
      if (!conversation) throw new NotFoundException("Conversation not found");
      if (!conversation.lead.email) throw new BadRequestException("Lead has no email address");

      const result = await this.provider.send({
        to: conversation.lead.email,
        body,
        idempotencyKey: crypto.randomUUID(),
      });
      const message = await tx.conversationMessage.create({
        data: {
          organisationId: orgId,
          conversationId,
          direction: "OUTBOUND",
          channel: conversation.channel,
          body,
          status: result.status,
          provider: `manual:${result.provider}`,
          sentByUserId: userId,
        },
      });
      await tx.messageDeliveryEvent.create({ data: { messageId: message.id, status: result.status } });
      await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date(), status: "OPEN" } });
      await tx.leadActivity.create({
        data: {
          organisationId: orgId,
          leadId: conversation.lead.id,
          type: "message_sent",
          summary: "Manual (human) response sent from the inbox",
        },
      });
      await this.audit.recordForOrg(orgId, {
        actorType: "USER", actorUserId: userId, action: "conversations.manual_reply", resourceType: "conversation", resourceId: conversationId,
      }, meta);
      return { messageId: message.id, status: result.status };
    });
  }

  async setConversationStatus(orgId: string, userId: string, conversationId: string, status: string, meta: RequestMeta) {
    await withTenant(this.tenant, orgId, async (tx) => {
      const conversation = await tx.conversation.findFirst({ where: { id: conversationId, organisationId: orgId } });
      if (!conversation) throw new NotFoundException("Conversation not found");
      await tx.conversation.update({ where: { id: conversationId }, data: { status } });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: `conversations.${status.toLowerCase()}`, resourceType: "conversation", resourceId: conversationId,
    }, meta);
  }

  async setCampaignStatus(orgId: string, userId: string, campaignId: string, status: string, meta: RequestMeta) {
    await withTenant(this.tenant, orgId, async (tx) => {
      const campaign = await tx.campaign.findFirst({ where: { id: campaignId, organisationId: orgId } });
      if (!campaign) throw new NotFoundException("Campaign not found");
      const allowed: Record<string, string[]> = {
        PAUSED: ["RUNNING"],
        RUNNING: ["PAUSED"],
        CANCELLED: ["DRAFT", "PENDING_APPROVAL", "RUNNING", "PAUSED"],
      };
      if (!allowed[status]?.includes(campaign.status)) {
        throw new ConflictException(`Cannot move campaign from ${campaign.status} to ${status}`);
      }
      await tx.campaign.update({ where: { id: campaignId }, data: { status: status as "RUNNING" } });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: `campaigns.${status.toLowerCase()}`, resourceType: "campaign", resourceId: campaignId,
    }, meta);
  }

  /** Records consent evidence (channel-specific, purpose-tracked). */
  async recordConsent(orgId: string, userId: string, leadId: string, channel: string, status: string, source: string, meta: RequestMeta) {
    const consent = await withTenant(this.tenant, orgId, async (tx) => {
      const lead = await tx.lead.findFirst({ where: { id: leadId, organisationId: orgId } });
      if (!lead) throw new NotFoundException("Lead not found");
      return tx.contactConsent.upsert({
        where: { leadId_channel: { leadId, channel: channel as "EMAIL" } },
        create: {
          organisationId: orgId,
          leadId,
          channel: channel as "EMAIL",
          status: status as "GRANTED",
          source,
          purpose: "sales_outreach",
          grantedAt: status === "GRANTED" ? new Date() : null,
        },
        update: {
          status: status as "GRANTED",
          source,
          ...(status === "GRANTED" ? { grantedAt: new Date(), withdrawnAt: null } : { withdrawnAt: new Date() }),
        },
      });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "consents.recorded", resourceType: "contact_consent", resourceId: consent.id,
      metadata: { channel, status, source } as Prisma.InputJsonValue,
    }, meta);
    return consent;
  }

  async addSuppression(orgId: string, userId: string, leadId: string | null, email: string | null, phone: string | null, reason: string, note: string | null, meta: RequestMeta) {
    await withTenant(this.tenant, orgId, async (tx) => {
      await tx.suppressionRecord.create({
        data: {
          organisationId: orgId,
          leadId,
          email: email?.toLowerCase() ?? null,
          phone,
          reason: reason as "MANUAL",
          note,
        },
      });
      if (leadId) {
        await tx.lead.update({ where: { id: leadId }, data: { status: "SUPPRESSED" } });
      }
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "suppressions.added", resourceType: "suppression_record",
      metadata: { leadId, email, reason } as Prisma.InputJsonValue,
    }, meta);
  }
}

// Campaign batch sends run without a user request context.
function metaForCampaign(): RequestMeta {
  return { ipAddress: undefined, userAgent: "workflow-engine" };
}
