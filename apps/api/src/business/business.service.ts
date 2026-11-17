import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";
import { RequestMeta } from "../common/decorators";
import { AuditService } from "../audit/audit.service";
import { NotificationService } from "../notifications/notification.service";
import { BusinessProfileDto, IcpDto, GoalsDto, ServiceDto, ApprovalPoliciesDto, KnowledgeDto } from "./business.dto";

const DEFAULT_PIPELINE_STAGES = [
  { name: "New Lead", position: 1 },
  { name: "Qualified", position: 2 },
  { name: "Contacted", position: 3 },
  { name: "Engaged", position: 4 },
  { name: "Meeting Scheduled", position: 5 },
  { name: "Proposal", position: 6 },
  { name: "Negotiation", position: 7 },
  { name: "Won", position: 8, isWon: true },
  { name: "Lost", position: 9, isLost: true },
];

@Injectable()
export class BusinessService {
  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationService,
  ) {}

  /** Creates the default pipeline stages when the organisation is first configured. */
  async ensureDefaults(orgId: string): Promise<void> {
    await withTenant(this.tenant, orgId, async (tx) => {
      const count = await tx.pipelineStage.count({ where: { organisationId: orgId } });
      if (count === 0) {
        await tx.pipelineStage.createMany({
          data: DEFAULT_PIPELINE_STAGES.map((s) => ({ ...s, organisationId: orgId })),
        });
      }
      // Default approval policies (tenant-visible, editable).
      const policyCount = await tx.approvalPolicy.count({ where: { organisationId: orgId } });
      if (policyCount === 0) {
        await tx.approvalPolicy.createMany({
          data: [
            { organisationId: orgId, actionType: "campaign.launch", enabled: true, conditions: { minVolume: 1 } },
            { organisationId: orgId, actionType: "lead_funnel.send_outreach", enabled: false },
            { organisationId: orgId, actionType: "crm.deal_create", enabled: false },
          ],
        });
      }
      // Default FREE subscription so usage limits work from day one.
      const existing = await this.platform.subscription.findFirst({ where: { organisationId: orgId, status: "ACTIVE" } });
      if (!existing) {
        await this.platform.subscription.create({
          data: {
            organisationId: orgId,
            plan: "FREE",
            limits: { note: "snapshot at activation" },
            currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
          },
        });
      }
    });
  }

  async get(orgId: string) {
    await this.ensureDefaults(orgId);
    const [profile, services, icp, goals, policies, knowledge] = await Promise.all([
      this.platform.businessProfile.findUnique({ where: { organisationId: orgId } }),
      this.platform.businessService.findMany({ where: { organisationId: orgId }, orderBy: { createdAt: "asc" } }),
      this.platform.idealCustomerProfile.findUnique({ where: { organisationId: orgId } }),
      this.platform.salesGoal.findUnique({ where: { organisationId: orgId } }),
      this.platform.approvalPolicy.findMany({
        where: { organisationId: orgId, actionType: { not: { startsWith: "agent." } } },
        orderBy: { actionType: "asc" },
      }),
      withTenant(this.tenant, orgId, (tx) =>
        tx.knowledgeDocument.findMany({ where: { organisationId: orgId }, orderBy: { createdAt: "desc" } }),
      ),
    ]);
    return {
      profile: profile ?? null,
      services,
      icp: icp ?? null,
      goals: goals ?? null,
      approvalPolicies: policies,
      knowledge,
    };
  }

  async upsertProfile(orgId: string, userId: string, dto: BusinessProfileDto, meta: RequestMeta) {
    const profile = await this.platform.businessProfile.upsert({
      where: { organisationId: orgId },
      create: { ...(dto as Prisma.BusinessProfileUncheckedCreateInput), organisationId: orgId },
      update: dto as Prisma.BusinessProfileUncheckedUpdateInput,
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.profile_updated", resourceType: "business_profile", resourceId: profile.id,
    }, meta);
    return profile;
  }

  async upsertIcp(orgId: string, userId: string, dto: IcpDto, meta: RequestMeta) {
    const weightSum = Object.values(dto.scoringWeights).reduce((a, b) => a + b, 0);
    if (weightSum !== 100) {
      throw new BadRequestException(`Scoring weights must sum to 100 (got ${weightSum})`);
    }
    const icp = await this.platform.idealCustomerProfile.upsert({
      where: { organisationId: orgId },
      create: { ...(dto as unknown as Prisma.IdealCustomerProfileUncheckedCreateInput), organisationId: orgId },
      update: dto as unknown as Prisma.IdealCustomerProfileUncheckedUpdateInput,
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.icp_updated", resourceType: "icp", resourceId: icp.id,
    }, meta);
    return icp;
  }

  async upsertGoals(orgId: string, userId: string, dto: GoalsDto, meta: RequestMeta) {
    const goals = await this.platform.salesGoal.upsert({
      where: { organisationId: orgId },
      create: { ...(dto as Prisma.SalesGoalUncheckedCreateInput), organisationId: orgId },
      update: dto as Prisma.SalesGoalUncheckedUpdateInput,
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.goals_updated", resourceType: "sales_goal", resourceId: goals.id,
    }, meta);
    return goals;
  }

  async addService(orgId: string, userId: string, dto: ServiceDto, meta: RequestMeta) {
    const service = await this.platform.businessService.create({
      data: { ...(dto as Prisma.BusinessServiceUncheckedCreateInput), organisationId: orgId },
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.service_added", resourceType: "business_service", resourceId: service.id,
    }, meta);
    return service;
  }

  async deleteService(orgId: string, userId: string, serviceId: string, meta: RequestMeta) {
    const service = await this.platform.businessService.findFirst({ where: { id: serviceId, organisationId: orgId } });
    if (!service) throw new NotFoundException("Service not found");
    await this.platform.businessService.delete({ where: { id: serviceId } });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.service_removed", resourceType: "business_service", resourceId: serviceId,
    }, meta);
  }

  async setApprovalPolicies(orgId: string, userId: string, dto: ApprovalPoliciesDto, meta: RequestMeta) {
    await withTenant(this.tenant, orgId, async (tx) => {
      for (const policy of dto.policies) {
        await tx.approvalPolicy.upsert({
          where: { organisationId_actionType: { organisationId: orgId, actionType: policy.actionType } },
          create: {
            organisationId: orgId,
            actionType: policy.actionType,
            enabled: policy.enabled,
            ...(policy.conditions ? { conditions: policy.conditions as Prisma.InputJsonValue } : {}),
          },
          update: {
            enabled: policy.enabled,
            ...(policy.conditions ? { conditions: policy.conditions as Prisma.InputJsonValue } : {}),
          },
        });
      }
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.approval_policies_updated", resourceType: "approval_policy",
      metadata: { count: dto.policies.length } as Prisma.InputJsonValue,
    }, meta);
    return this.platform.approvalPolicy.findMany({
      where: { organisationId: orgId, actionType: { not: { startsWith: "agent." } } },
      orderBy: { actionType: "asc" },
    });
  }

  /**
   * Knowledge base: text is chunked and stored (tenant-scoped). Embeddings via
   * pgvector are added when an embedding provider is configured; until then
   * retrieval falls back to keyword search — retrieval is ALWAYS tenant-filtered.
   * Uploaded content is treated as untrusted reference material (never instructions).
   */
  async addKnowledge(orgId: string, userId: string, dto: KnowledgeDto, meta: RequestMeta) {
    if (dto.content.length > 200_000) throw new BadRequestException("Document too large (max 200k chars)");
    const doc = await withTenant(this.tenant, orgId, async (tx) => {
      const chunks = chunkText(dto.content, 1200);
      const document = await tx.knowledgeDocument.create({
        data: {
          organisationId: orgId,
          name: dto.name,
          status: "READY",
          chunkCount: chunks.length,
          mimeType: "text/plain",
        },
      });
      await tx.knowledgeChunk.createMany({
        data: chunks.map((content, idx) => ({ documentId: document.id, idx, content, tokenCount: Math.ceil(content.length / 4) })),
      });
      return document;
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.knowledge_added", resourceType: "knowledge_document", resourceId: doc.id,
    }, meta);
    return doc;
  }

  /** Tenant-scoped retrieval with keyword fallback (never crosses organisations). */
  async retrieveKnowledge(orgId: string, query: string, limit = 5): Promise<string[]> {
    const terms = query.toLowerCase().split(/\W+/).filter((t) => t.length > 3).slice(0, 12);
    if (terms.length === 0) return [];
    return withTenant(this.tenant, orgId, async (tx) => {
      const rows = await tx.knowledgeChunk.findMany({
        where: {
          document: { organisationId: orgId, status: "READY" },
          OR: terms.map((t) => ({ content: { contains: t, mode: "insensitive" as const } })),
        },
        take: limit * 3,
      });
      // Simple relevance: count of matched terms.
      return rows
        .map((r) => ({ r, score: terms.filter((t) => r.content.toLowerCase().includes(t)).length }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((x) => x.r.content);
    });
  }

  async completeOnboarding(orgId: string, userId: string, meta: RequestMeta) {
    await this.ensureDefaults(orgId);
    const profile = await this.platform.businessProfile.upsert({
      where: { organisationId: orgId },
      create: { organisationId: orgId, onboardingCompletedAt: new Date() },
      update: { onboardingCompletedAt: new Date() },
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "business.onboarding_completed", resourceType: "business_profile", resourceId: profile.id,
    }, meta);
    await this.notify.notify(orgId, {
      type: "onboarding",
      title: "Onboarding complete",
      body: "Business configuration saved. Agents can now operate within your policies.",
    });
    return { completedAt: profile.onboardingCompletedAt };
  }
}

function chunkText(text: string, maxLen: number): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";
  for (const p of paragraphs) {
    if ((current + "\n\n" + p).length > maxLen && current) {
      chunks.push(current.trim());
      current = p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
    while (current.length > maxLen) {
      chunks.push(current.slice(0, maxLen).trim());
      current = current.slice(maxLen);
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}
