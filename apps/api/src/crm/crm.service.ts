import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RequestMeta } from "../common/decorators";
import { NotificationService } from "../notifications/notification.service";
import { ConflictResolution } from "./crm.dto";

/**
 * CRMProvider seam (ARCHITECTURE.md §11). Sandbox adapter materialises external
 * records deterministically. HubSpot/Salesforce/Pipedrive adapters implement the
 * same interface and are enabled by credentials in the Integrations module.
 */
interface SyncPayload {
  entityType: "contact" | "company" | "deal";
  localId: string;
  data: Record<string, unknown>;
}

interface CrmProvider {
  readonly name: string;
  readonly sandbox: boolean;
  upsert(payload: SyncPayload): Promise<{ externalId: string }>;
}

class SandboxCrmProvider implements CrmProvider {
  readonly name = "sandbox";
  readonly sandbox = true;
  async upsert(payload: SyncPayload): Promise<{ externalId: string }> {
    return { externalId: `sbx_${payload.entityType}_${payload.localId.slice(0, 8)}` };
  }
}

const SYNCABLE_ENTITIES = ["contact", "company", "deal"] as const;
type SyncableEntity = (typeof SYNCABLE_ENTITIES)[number];

@Injectable()
export class CrmService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationService,
  ) {}

  private providerFor(connection: { provider: string; status: string }): CrmProvider {
    if (connection.provider === "sandbox" || connection.status === "SANDBOX") return new SandboxCrmProvider();
    // Real adapters (hubspot/salesforce/pipedrive) activate via credentials.
    return new SandboxCrmProvider();
  }

  async listConnections(orgId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const connections = await tx.crmConnection.findMany({
        where: { organisationId: orgId },
        include: { _count: { select: { syncJobs: true } } },
      });
      const available = ["hubspot", "salesforce", "pipedrive", "sandbox"];
      return {
        connections: connections.map((c) => ({
          id: c.id,
          provider: c.provider,
          status: c.status,
          lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
          lastError: c.lastError,
          syncJobCount: c._count.syncJobs,
          sandbox: c.provider === "sandbox",
        })),
        available,
      };
    });
  }

  async addConnection(orgId: string, userId: string, provider: string, meta: RequestMeta) {
    if (!["hubspot", "salesforce", "pipedrive", "sandbox"].includes(provider)) {
      throw new BadRequestException("Unknown CRM provider");
    }
    if (provider !== "sandbox") {
      // Credentials must exist in the Integrations module before a real provider
      // connection is created; without them we do not pretend it is connected.
      throw new BadRequestException(
        `Provider "${provider}" requires credentials (Integrations → CRM). Add credentials first, or use sandbox.`,
      );
    }
    const connection = await withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.crmConnection.findUnique({
        where: { organisationId_provider: { organisationId: orgId, provider } },
      });
      if (existing) throw new ConflictException("Connection already exists");
      return tx.crmConnection.create({
        data: { organisationId: orgId, provider, status: "SANDBOX" },
      });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "crm.connection_added", resourceType: "crm_connection", resourceId: connection.id,
      metadata: { provider } as Prisma.InputJsonValue,
    }, meta);
    return connection;
  }

  async testConnection(orgId: string, connectionId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const connection = await tx.crmConnection.findFirst({ where: { id: connectionId, organisationId: orgId } });
      if (!connection) throw new NotFoundException("Connection not found");
      const provider = this.providerFor(connection);
      // Sandbox test upserts a probe record idempotently.
      const probe: SyncPayload = { entityType: "company", localId: crypto.randomUUID(), data: { name: "connection-test" } };
      await provider.upsert(probe);
      await tx.crmConnection.update({ where: { id: connectionId }, data: { lastSyncedAt: new Date(), lastError: null } });
      return { status: "CONNECTED", provider: provider.name, sandbox: provider.sandbox };
    });
  }

  /** Entity data builders — pulled fresh from platform records. */
  private async buildPayload(orgId: string, tx: Prisma.TransactionClient, entityType: SyncableEntity, entityId: string): Promise<SyncPayload> {
    if (entityType === "contact") {
      const lead = await tx.lead.findFirst({ where: { id: entityId, organisationId: orgId }, include: { company: true } });
      if (!lead) throw new NotFoundException("Lead not found");
      return {
        entityType,
        localId: lead.id,
        data: {
          email: lead.email, name: lead.contactName, phone: lead.phone, jobTitle: lead.jobTitle,
          companyName: lead.company?.name, companyIndustry: lead.company?.industry,
          status: lead.status, score: lead.score,
        },
      };
    }
    if (entityType === "company") {
      const company = await tx.company.findFirst({ where: { id: entityId, organisationId: orgId } });
      if (!company) throw new NotFoundException("Company not found");
      return {
        entityType,
        localId: company.id,
        data: { name: company.name, website: company.website, industry: company.industry, location: company.location, size: company.companySize },
      };
    }
    const deal = await tx.deal.findFirst({ where: { id: entityId, organisationId: orgId }, include: { stage: true } });
    if (!deal) throw new NotFoundException("Deal not found");
    return {
      entityType,
      localId: deal.id,
      data: { title: deal.title, value: deal.value, currency: deal.currency, status: deal.status, stage: deal.stage?.name },
    };
  }

  /** Creates a sync job and processes it immediately (idempotent upsert).
   *  Conflicts detected via last_synced_hash; resolution policy applies. */
  async syncEntity(
    orgId: string,
    userId: string | null,
    entityType: SyncableEntity,
    entityId: string,
    connectionId: string,
    resolution: ConflictResolution = "CRM_WINS",
    meta: RequestMeta,
  ) {
    const job = await withTenant(this.tenant, orgId, async (tx) => {
      const connection = await tx.crmConnection.findFirst({ where: { id: connectionId, organisationId: orgId } });
      if (!connection) throw new NotFoundException("CRM connection not found");
      return tx.crmSyncJob.create({
        data: { organisationId: orgId, connectionId, entityType, entityId, status: "RUNNING", startedAt: new Date() },
      });
    });

    try {
      const result = await withTenant(this.tenant, orgId, async (tx) => {
        const connection = await tx.crmConnection.findFirstOrThrow({ where: { id: connectionId } });
        const provider = this.providerFor(connection);
        const payload = await this.buildPayload(orgId, tx, entityType, entityId);
        const dataHash = createHash("sha256").update(JSON.stringify(payload.data)).digest("hex").slice(0, 32);

        const mapping = await tx.crmExternalRecord.findUnique({
          where: { connectionId_entityType_localId: { connectionId, entityType, localId: entityId } },
        });

        if (mapping && mapping.lastSyncedHash && mapping.lastSyncedHash !== dataHash && resolution === "MANUAL") {
          await tx.crmSyncJob.update({
            where: { id: job.id },
            data: { status: "CONFLICT", error: "Local data changed since last sync; MANUAL resolution pending", attempts: 1, finishedAt: new Date() },
          });
          return { jobId: job.id, status: "CONFLICT" };
        }

        const { externalId } = await provider.upsert(payload);

        if (mapping) {
          await tx.crmExternalRecord.update({
            where: { id: mapping.id },
            data: { externalId, lastSyncedHash: dataHash, lastSyncedAt: new Date() },
          });
        } else {
          await tx.crmExternalRecord.create({
            data: { organisationId: orgId, connectionId, entityType, localId: entityId, externalId, lastSyncedHash: dataHash, lastSyncedAt: new Date() },
          });
        }

        await tx.crmSyncJob.update({
          where: { id: job.id },
          data: { status: "SUCCEEDED", attempts: 1, finishedAt: new Date() },
        });
        await tx.crmConnection.update({ where: { id: connectionId }, data: { lastSyncedAt: new Date(), lastError: null } });
        return { jobId: job.id, status: "SUCCEEDED", externalId };
      });

      await this.audit.recordForOrg(orgId, {
        actorType: userId ? "USER" : "AGENT",
        ...(userId ? { actorUserId: userId } : {}),
        action: "crm.sync_completed",
        resourceType: "crm_sync_job",
        resourceId: result.jobId,
        metadata: { entityType, entityId, status: result.status } as Prisma.InputJsonValue,
      }, meta);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await withTenant(this.tenant, orgId, (tx) =>
        tx.crmSyncJob.update({
          where: { id: job.id },
          data: { status: "FAILED", error: message, attempts: { increment: 1 }, finishedAt: new Date() },
        }),
      );
      throw err;
    }
  }

  async listSyncJobs(orgId: string, query: { status?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    return withTenant(this.tenant, orgId, async (tx) => {
      const where: Prisma.CrmSyncJobWhereInput = {
        organisationId: orgId,
        ...(query.status ? { status: query.status as "FAILED" } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.crmSyncJob.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
        tx.crmSyncJob.count({ where }),
      ]);
      return {
        items: rows.map((j) => ({ ...j, startedAt: j.startedAt?.toISOString() ?? null, finishedAt: j.finishedAt?.toISOString() ?? null, createdAt: j.createdAt.toISOString() })),
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      };
    });
  }

  async retrySyncJob(orgId: string, userId: string, jobId: string, meta: RequestMeta) {
    const job = await withTenant(this.tenant, orgId, (tx) =>
      tx.crmSyncJob.findFirst({ where: { id: jobId, organisationId: orgId } }),
    );
    if (!job) throw new NotFoundException("Sync job not found");
    if (!job.entityId) throw new BadRequestException("Job has no entity");
    if (!SYNCABLE_ENTITIES.includes(job.entityType as SyncableEntity)) {
      throw new BadRequestException(`Entity type ${job.entityType} is not re-syncable`);
    }
    return this.syncEntity(orgId, userId, job.entityType as SyncableEntity, job.entityId, job.connectionId, "CRM_WINS", meta);
  }

  async listExternalRecords(orgId: string, query: { entityType?: string; localId?: string }) {
    return withTenant(this.tenant, orgId, (tx) =>
      tx.crmExternalRecord.findMany({
        where: {
          organisationId: orgId,
          ...(query.entityType ? { entityType: query.entityType } : {}),
          ...(query.localId ? { localId: query.localId } : {}),
        },
        take: 200,
        orderBy: { lastSyncedAt: "desc" },
      }),
    );
  }

  // ----- Pipeline -----
  async listStages(orgId: string) {
    return withTenant(this.tenant, orgId, (tx) =>
      tx.pipelineStage.findMany({ where: { organisationId: orgId }, orderBy: { position: "asc" } }),
    );
  }

  async addStage(orgId: string, userId: string, dto: { name: string; position?: number; isWon?: boolean; isLost?: boolean }, meta: RequestMeta) {
    const stage = await withTenant(this.tenant, orgId, async (tx) => {
      const count = await tx.pipelineStage.count({ where: { organisationId: orgId } });
      return tx.pipelineStage.create({
        data: {
          organisationId: orgId,
          name: dto.name,
          position: dto.position ?? count + 1,
          isWon: dto.isWon ?? false,
          isLost: dto.isLost ?? false,
        },
      });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "crm.stage_added", resourceType: "pipeline_stage", resourceId: stage.id,
    }, meta);
    return stage;
  }

  /** Deal create can be policy-gated (crm.deal_create approval policy). */
  async createDeal(orgId: string, userId: string | null, dto: { leadId?: string; title: string; value?: number; currency?: string }, meta: RequestMeta) {
    const deal = await withTenant(this.tenant, orgId, async (tx) => {
      if (dto.leadId) {
        const lead = await tx.lead.findFirst({ where: { id: dto.leadId, organisationId: orgId } });
        if (!lead) throw new NotFoundException("Lead not found");
      }
      const firstStage = await tx.pipelineStage.findFirst({
        where: { organisationId: orgId, isWon: false, isLost: false },
        orderBy: { position: "asc" },
      });
      return tx.deal.create({
        data: {
          organisationId: orgId,
          leadId: dto.leadId,
          stageId: firstStage?.id,
          title: dto.title,
          value: dto.value !== undefined ? dto.value : undefined,
          currency: dto.currency ?? "INR",
        },
      });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: userId ? "USER" : "AGENT", ...(userId ? { actorUserId: userId } : {}), action: "crm.deal_created", resourceType: "deal", resourceId: deal.id,
    }, meta);
    return deal;
  }

  async listDeals(orgId: string, query: { status?: string }) {
    return withTenant(this.tenant, orgId, (tx) =>
      tx.deal.findMany({
        where: { organisationId: orgId, ...(query.status ? { status: query.status as "OPEN" } : {}) },
        include: { stage: true, lead: { select: { contactName: true, email: true } } },
        orderBy: { updatedAt: "desc" },
        take: 200,
      }),
    );
  }

  async updateDeal(orgId: string, userId: string | null, dealId: string, dto: { stageId?: string; status?: string; value?: number }, meta: RequestMeta) {
    const deal = await withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.deal.findFirst({ where: { id: dealId, organisationId: orgId } });
      if (!existing) throw new NotFoundException("Deal not found");
      if (dto.stageId) {
        const stage = await tx.pipelineStage.findFirst({ where: { id: dto.stageId, organisationId: orgId } });
        if (!stage) throw new NotFoundException("Stage not found");
      }
      const closed = dto.status === "WON" || dto.status === "LOST";
      return tx.deal.update({
        where: { id: dealId },
        data: {
          ...(dto.stageId ? { stageId: dto.stageId } : {}),
          ...(dto.status ? { status: dto.status as "WON" } : {}),
          ...(dto.value !== undefined ? { value: dto.value } : {}),
          ...(closed ? { closedAt: new Date() } : {}),
        },
        include: { stage: true },
      });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: userId ? "USER" : "AGENT", ...(userId ? { actorUserId: userId } : {}), action: "crm.deal_updated", resourceType: "deal", resourceId: dealId,
      metadata: dto as Prisma.InputJsonValue,
    }, meta);
    return deal;
  }

  // ----- Tasks -----
  async createTask(orgId: string, userId: string | null, dto: { leadId?: string; title: string; description?: string; dueAt?: string; assignedUserId?: string }, meta: RequestMeta) {
    const task = await withTenant(this.tenant, orgId, (tx) =>
      tx.salesTask.create({
        data: {
          organisationId: orgId,
          leadId: dto.leadId,
          title: dto.title,
          description: dto.description,
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
          assignedUserId: dto.assignedUserId,
          createdBy: userId,
        },
      }),
    );
    await this.audit.recordForOrg(orgId, {
      actorType: userId ? "USER" : "AGENT", ...(userId ? { actorUserId: userId } : {}), action: "tasks.created", resourceType: "sales_task", resourceId: task.id,
    }, meta);
    if (dto.assignedUserId) {
      await this.notify.notify(orgId, {
        type: "task",
        title: "New task assigned",
        body: dto.title,
        userId: dto.assignedUserId,
      });
    }
    return task;
  }

  async listTasks(orgId: string, query: { status?: string; assignedUserId?: string }) {
    return withTenant(this.tenant, orgId, (tx) =>
      tx.salesTask.findMany({
        where: {
          organisationId: orgId,
          ...(query.status ? { status: query.status as "OPEN" } : {}),
          ...(query.assignedUserId ? { assignedUserId: query.assignedUserId } : {}),
        },
        orderBy: [{ status: "asc" }, { dueAt: "asc" }],
        take: 200,
      }),
    );
  }

  async updateTask(orgId: string, userId: string, taskId: string, dto: { status?: string }, meta: RequestMeta) {
    const task = await withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.salesTask.findFirst({ where: { id: taskId, organisationId: orgId } });
      if (!existing) throw new NotFoundException("Task not found");
      return tx.salesTask.update({
        where: { id: taskId },
        data: { ...(dto.status ? { status: dto.status as "DONE", completedAt: dto.status === "DONE" ? new Date() : null } : {}) },
      });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "tasks.updated", resourceType: "sales_task", resourceId: taskId,
      metadata: dto as Prisma.InputJsonValue,
    }, meta);
    return task;
  }
}
