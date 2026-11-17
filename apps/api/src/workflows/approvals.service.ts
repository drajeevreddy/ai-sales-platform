import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { WorkflowEngine } from "./workflow.engine";
import { RequestMeta } from "../common/decorators";

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly engine: WorkflowEngine,
  ) {}

  async list(orgId: string, query: { status?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    return withTenant(this.tenant, orgId, async (tx) => {
      const where: Prisma.ApprovalRequestWhereInput = {
        organisationId: orgId,
        ...(query.status ? { status: query.status as "PENDING" } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.approvalRequest.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
        tx.approvalRequest.count({ where }),
      ]);
      return {
        items: rows.map((r) => ({
          id: r.id,
          actionType: r.actionType,
          status: r.status,
          reason: r.reason,
          payloadSummary: payloadSummary(r.payload),
          executionId: r.executionId,
          relatedType: r.relatedType,
          relatedId: r.relatedId,
          expiresAt: r.expiresAt.toISOString(),
          createdAt: r.createdAt.toISOString(),
        })),
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      };
    });
  }

  async detail(orgId: string, requestId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const request = await tx.approvalRequest.findFirst({
        where: { id: requestId, organisationId: orgId },
        include: { decisions: { orderBy: { createdAt: "asc" } } },
      });
      if (!request) throw new NotFoundException("Approval request not found");
      return {
        id: request.id,
        actionType: request.actionType,
        status: request.status,
        reason: request.reason,
        payload: request.payload,
        executionId: request.executionId,
        relatedType: request.relatedType,
        relatedId: request.relatedId,
        expiresAt: request.expiresAt.toISOString(),
        createdAt: request.createdAt.toISOString(),
        decidedAt: request.decidedAt?.toISOString() ?? null,
        decisions: request.decisions.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
      };
    });
  }

  /** Records an authorised decision (attributable, timestamped) and resumes
   *  the paused workflow when approved. Expiry is enforced. */
  async decide(orgId: string, userId: string, requestId: string, decision: "APPROVED" | "REJECTED", comment: string | null, meta: RequestMeta) {
    const request = await withTenant(this.tenant, orgId, async (tx) => {
      const request = await tx.approvalRequest.findFirst({ where: { id: requestId, organisationId: orgId } });
      if (!request) throw new NotFoundException("Approval request not found");
      if (request.status !== "PENDING") throw new ConflictException(`Request already ${request.status}`);
      if (request.expiresAt < new Date()) {
        await tx.approvalRequest.update({ where: { id: requestId }, data: { status: "EXPIRED" } });
        throw new ConflictException("Approval request expired");
      }
      return request;
    });

    await withTenant(this.tenant, orgId, async (tx) => {
      await tx.approvalRequest.update({
        where: { id: requestId },
        data: { status: decision, decidedAt: new Date() },
      });
      await tx.approvalDecision.create({
        data: { requestId, decidedBy: userId, decision, comment },
      });
    });

    await this.audit.recordForOrg(orgId, {
      actorType: "USER",
      actorUserId: userId,
      action: decision === "APPROVED" ? "approvals.granted" : "approvals.rejected",
      resourceType: "approval_request",
      resourceId: requestId,
      metadata: { actionType: request.actionType, comment } as Prisma.InputJsonValue,
    }, meta);

    if (decision === "APPROVED" && request.executionId) {
      await this.engine.onApprovalDecision(orgId, request.executionId, true);
    } else if (decision === "REJECTED" && request.executionId) {
      await this.engine.onApprovalDecision(orgId, request.executionId, false);
    } else if (decision === "APPROVED" && request.relatedType === "campaign" && request.relatedId) {
      // Campaign launches resume outside the workflow engine.
      await withTenant(this.tenant, orgId, (tx) =>
        tx.campaign.update({
          where: { id: request.relatedId! },
          data: { status: "RUNNING", launchedAt: new Date() },
        }),
      );
    } else if (decision === "REJECTED" && request.relatedType === "campaign" && request.relatedId) {
      await withTenant(this.tenant, orgId, (tx) =>
        tx.campaign.update({
          where: { id: request.relatedId! },
          data: { status: "CANCELLED" },
        }),
      );
    }
    return { status: decision };
  }
}

function payloadSummary(payload: Prisma.JsonValue): string {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const obj = payload as Record<string, unknown>;
    return Object.entries(obj)
      .slice(0, 6)
      .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 60)}`)
      .join(", ");
  }
  return JSON.stringify(payload).slice(0, 200);
}
