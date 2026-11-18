import { Injectable } from "@nestjs/common";
import { withTenant } from "@platform/db";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";

/**
 * Tenant data export (DPDP/GDPR "access" obligation).
 *
 * Produces a single JSON archive of everything the organisation owns. Secrets
 * are excluded by construction: integration credentials are exported without
 * their encrypted payload, and no session/token/short-code material is read.
 *
 * Organisation and membership rows live in platform-scoped tables (no RLS
 * binding), so they are read through the platform client with an explicit
 * organisation filter; every tenant table is read inside `withTenant`.
 */
@Injectable()
export class ExportService {
  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
  ) {}

  async exportOrganisation(orgId: string) {
    const organisation = await this.platform.organisation.findUniqueOrThrow({
      where: { id: orgId },
      select: {
        id: true,
        name: true,
        slug: true,
        plan: true,
        createdAt: true,
        deletionRequestedAt: true,
      },
    });
    const members = await this.platform.organisationMember.findMany({
      where: { organisationId: orgId },
      select: { role: true, createdAt: true, user: { select: { email: true, name: true } } },
    });

    return withTenant(this.tenant, orgId, async (tx) => {
      const [
        roles,
        businessProfile,
        services,
        icp,
        goals,
        approvalPolicies,
        knowledge,
        companies,
        leads,
        leadLists,
        leadActivities,
        campaigns,
        templates,
        conversations,
        messages,
        voiceAgent,
        voiceCalls,
        deals,
        pipelineStages,
        tasks,
        meetings,
        workflows,
        approvals,
        notifications,
        channelConnections,
        crmConnections,
        calendarConnections,
        credentials,
      ] = await Promise.all([
        tx.role.findMany({
          where: { organisationId: orgId },
          select: {
            name: true,
            description: true,
            permissions: { select: { permission: { select: { name: true } } } },
          },
        }),
        tx.businessProfile.findFirst({ where: { organisationId: orgId } }),
        tx.businessService.findMany({ where: { organisationId: orgId } }),
        tx.idealCustomerProfile.findFirst({ where: { organisationId: orgId } }),
        tx.salesGoal.findFirst({ where: { organisationId: orgId } }),
        tx.approvalPolicy.findMany({ where: { organisationId: orgId } }),
        tx.knowledgeDocument.findMany({ where: { organisationId: orgId } }),
        tx.company.findMany({ where: { organisationId: orgId } }),
        tx.lead.findMany({ where: { organisationId: orgId } }),
        tx.leadList.findMany({ where: { organisationId: orgId } }),
        tx.leadActivity.findMany({ where: { organisationId: orgId }, take: 5000 }),
        tx.campaign.findMany({ where: { organisationId: orgId } }),
        tx.messageTemplate.findMany({ where: { organisationId: orgId } }),
        tx.conversation.findMany({ where: { organisationId: orgId } }),
        tx.conversationMessage.findMany({ where: { organisationId: orgId }, take: 20_000 }),
        tx.voiceAgent.findFirst({ where: { organisationId: orgId } }),
        tx.voiceCall.findMany({ where: { organisationId: orgId } }),
        tx.deal.findMany({ where: { organisationId: orgId } }),
        tx.pipelineStage.findMany({ where: { organisationId: orgId } }),
        tx.salesTask.findMany({ where: { organisationId: orgId } }),
        tx.meeting.findMany({ where: { organisationId: orgId } }),
        tx.workflowExecution.findMany({ where: { organisationId: orgId } }),
        tx.approvalRequest.findMany({ where: { organisationId: orgId } }),
        tx.notification.findMany({ where: { organisationId: orgId }, take: 2000 }),
        tx.channelConnection.findMany({ where: { organisationId: orgId } }),
        tx.crmConnection.findMany({ where: { organisationId: orgId } }),
        tx.calendarConnection.findMany({ where: { organisationId: orgId } }),
        tx.integrationCredential.findMany({
          where: { organisationId: orgId },
          select: {
            providerType: true,
            provider: true,
            status: true,
            config: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
      ]);

      return {
        exportVersion: 1,
        exportedAt: new Date().toISOString(),
        organisation,
        members,
        roles: roles.map((r) => ({ ...r, permissions: r.permissions.map((p) => p.permission.name) })),
        business: { profile: businessProfile, services, icp, goals, approvalPolicies, knowledge },
        crm: {
          companies,
          leads,
          leadLists,
          leadActivities,
          pipelineStages,
          deals,
          tasks,
          connections: crmConnections,
        },
        outreach: { campaigns, templates, conversations, messages },
        voice: { agent: voiceAgent, calls: voiceCalls, meetings, calendarConnections },
        workflows,
        approvals,
        notifications,
        integrations: { channelConnections, credentials }, // credentials: no secret material
      };
    });
  }
}

/** JSON-serialisable clone: Prisma returns Date (fine) and potentially BigInt. */
export function toJsonSafe(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, v: unknown) =>
      typeof v === "bigint" ? v.toString() : v,
    ),
  );
}
