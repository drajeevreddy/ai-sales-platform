import { Injectable } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";
import { RequestMeta } from "../common/decorators";
import { AuditLogDto } from "@platform/shared-types";

export interface AuditEntry {
  actorType: "USER" | "SYSTEM" | "AGENT";
  actorUserId?: string;
  actorLabel?: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
  ) {}

  /** Platform-level event (organisationId may be set, e.g. org creation). */
  async recordPlatform(
    entry: AuditEntry & { organisationId?: string } & Partial<RequestMeta>,
  ): Promise<void> {
    await this.platform.auditLog.create({
      data: {
        organisationId: entry.organisationId,
        actorType: entry.actorType,
        actorUserId: entry.actorUserId,
        actorLabel: entry.actorLabel,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        metadata: entry.metadata as Prisma.InputJsonValue | undefined,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
      },
    });
  }

  /** Organisation-scoped event, written through the RLS-bound tenant client. */
  async recordForOrg(
    organisationId: string,
    entry: AuditEntry,
    meta?: Partial<RequestMeta>,
  ): Promise<void> {
    await withTenant(this.tenant, organisationId, (tx) =>
      tx.auditLog.create({
        data: {
          organisationId,
          actorType: entry.actorType,
          actorUserId: entry.actorUserId,
          actorLabel: entry.actorLabel,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId,
          metadata: entry.metadata as Prisma.InputJsonValue | undefined,
          ipAddress: meta?.ipAddress,
          userAgent: meta?.userAgent,
        },
      }),
    );
  }

  /** Org-scoped audit history. RLS + explicit filter both scope the query. */
  async listForOrg(
    organisationId: string,
    page: number,
    pageSize: number,
  ): Promise<{ items: AuditLogDto[]; total: number }> {
    return withTenant(this.tenant, organisationId, async (tx) => {
      const [rows, total] = await Promise.all([
        tx.auditLog.findMany({
          where: { organisationId },
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.auditLog.count({ where: { organisationId } }),
      ]);
      return {
        items: rows.map(toDto),
        total,
      };
    });
  }
}

function toDto(row: {
  id: string;
  organisationId: string | null;
  actorType: string;
  actorUserId: string | null;
  actorLabel: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: Date;
}): AuditLogDto {
  return {
    id: row.id,
    organisationId: row.organisationId,
    actorType: row.actorType,
    actorUserId: row.actorUserId,
    actorLabel: row.actorLabel,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    metadata: row.metadata,
    ipAddress: row.ipAddress,
    createdAt: row.createdAt.toISOString(),
  };
}
