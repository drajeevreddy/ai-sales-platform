import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { UsageService } from "../usage/usage.service";
import { AgentsService } from "../agents/agents.service";
import { RequestMeta } from "../common/decorators";
import { NotificationService } from "../notifications/notification.service";

export interface ImportRow {
  companyName?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  industry?: string;
  location?: string;
  companySize?: number;
}

@Injectable()
export class LeadsService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly usage: UsageService,
    private readonly agents: AgentsService,
    private readonly notify: NotificationService,
  ) {}

  /** CSV/manual import with normalisation and deduplication by email, then
   *  company name + phone fallback. Duplicate rows are reported, not inserted. */
  async import(orgId: string, userId: string, rows: ImportRow[], sourceLabel: string, meta: RequestMeta) {
    if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestException("No rows provided");
    if (rows.length > 5_000) throw new BadRequestException("Import batch too large (max 5000 rows)");

    await this.usage.enforceLimit(orgId, "leads", rows.length);

    const seenEmails = new Set<string>();
    const duplicates: string[] = [];
    const prepared: { row: ImportRow; dedupeKey: string }[] = [];

    for (const [i, row] of rows.entries()) {
      const email = row.email?.trim().toLowerCase() || null;
      const key = email ?? `${(row.companyName ?? "").trim().toLowerCase()}|${(row.phone ?? "").trim()}`;
      if (!email && !(row.companyName ?? "").trim()) {
        duplicates.push(`row ${i + 1}: missing both email and company name`);
        continue;
      }
      if (seenEmails.has(key)) {
        duplicates.push(`row ${i + 1}: duplicate of an earlier row in this batch (${key})`);
        continue;
      }
      seenEmails.add(key);
      prepared.push({ row, dedupeKey: key });
    }

    const result = await withTenant(this.tenant, orgId, async (tx) => {
      const imported: { id: string; email: string | null; companyName: string | null }[] = [];
      for (const { row } of prepared) {
        const email = row.email?.trim().toLowerCase() || null;
        // DB-level dedupe: unique (organisationId, email).
        if (email) {
          const existing = await tx.lead.findFirst({ where: { organisationId: orgId, email } });
          if (existing) {
            duplicates.push(`${email}: already exists as lead ${existing.id}`);
            continue;
          }
        }
        // Company upsert by name within the tenant.
        let companyId: string | null = null;
        const companyName = row.companyName?.trim();
        if (companyName) {
          const existingCompany = await tx.company.findFirst({
            where: { organisationId: orgId, name: companyName },
          });
          const company = existingCompany
            ? await tx.company.update({
                where: { id: existingCompany.id },
                data: {
                  industry: row.industry?.trim() || undefined,
                  location: row.location?.trim() || undefined,
                  companySize: row.companySize ?? undefined,
                },
              })
            : await tx.company.create({
                data: {
                  organisationId: orgId,
                  name: companyName,
                  industry: row.industry?.trim() || null,
                  location: row.location?.trim() || null,
                  companySize: row.companySize ?? null,
                },
              });
          companyId = company.id;
        }
        const lead = await tx.lead.create({
          data: {
            organisationId: orgId,
            companyId,
            contactName: row.contactName?.trim() || null,
            email,
            phone: row.phone?.trim() || null,
            jobTitle: row.jobTitle?.trim() || null,
            status: "IMPORTED",
            source: sourceLabel || "csv_import",
            missingFields: (["email", "phone", "contactName", "industry", "location", "companySize"] as const).filter((f) => !row[f]),
            lastActivityAt: new Date(),
          },
        });
        await tx.leadActivity.create({
          data: {
            organisationId: orgId,
            leadId: lead.id,
            type: "imported",
            summary: `Imported from ${sourceLabel || "csv_import"}`,
          },
        });
        imported.push({ id: lead.id, email: lead.email, companyName: companyName ?? null });
      }
      return imported;
    });

    await this.usage.record(orgId, "leads", result.length, { source: sourceLabel });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER",
      actorUserId: userId,
      action: "leads.imported",
      resourceType: "lead",
      metadata: { imported: result.length, duplicates: duplicates.length, source: sourceLabel } as Prisma.InputJsonValue,
    }, meta);
    await this.notify.notify(orgId, {
      type: "leads",
      title: `${result.length} leads imported`,
      body: duplicates.length ? `${duplicates.length} duplicate/invalid rows were skipped.` : undefined,
    });

    return { imported: result.length, duplicates, leads: result.map((l) => ({ id: l.id })) };
  }

  async list(
    orgId: string,
    query: { status?: string; q?: string; page?: number; pageSize?: number; sort?: string },
  ) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const where: Prisma.LeadWhereInput = {
      organisationId: orgId,
      deletedAt: null,
      ...(query.status ? { status: query.status as Prisma.EnumLeadStatusFilter["equals"] } : {}),
      ...(query.q
        ? {
            OR: [
              { contactName: { contains: query.q, mode: "insensitive" } },
              { email: { contains: query.q, mode: "insensitive" } },
              { phone: { contains: query.q } },
              { company: { name: { contains: query.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.LeadOrderByWithRelationInput =
      query.sort === "created_desc" ? { createdAt: "desc" } : { score: "desc" };
    const [rows, total] = await Promise.all([
      withTenant(this.tenant, orgId, (tx) =>
        tx.lead.findMany({
          where,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: { company: { select: { name: true, industry: true, location: true } } },
        }),
      ),
      withTenant(this.tenant, orgId, (tx) => tx.lead.count({ where })),
    ]);
    return {
      items: rows.map((l) => ({
        id: l.id,
        contactName: l.contactName,
        companyName: l.company?.name ?? null,
        email: l.email,
        phone: l.phone,
        status: l.status,
        score: l.score,
        icpMatch: l.icpMatch,
        source: l.source,
        industry: l.company?.industry ?? null,
        location: l.company?.location ?? null,
        createdAt: l.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
      pageCount: Math.ceil(total / pageSize),
    };
  }

  async detail(orgId: string, leadId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const lead = await tx.lead.findFirst({
        where: { id: leadId, organisationId: orgId, deletedAt: null },
        include: {
          company: true,
          activities: { orderBy: { createdAt: "desc" }, take: 50 },
          scores: { orderBy: { createdAt: "desc" }, take: 5 },
          consents: true,
          suppressions: true,
        },
      });
      if (!lead) throw new NotFoundException("Lead not found");
      return {
        ...lead,
        activities: lead.activities.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
        scores: lead.scores.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
      };
    });
  }

  async qualify(orgId: string, leadId: string) {
    return this.agents.qualifyLead(orgId, leadId);
  }

  async assign(orgId: string, userId: string, leadId: string, assigneeId: string | null, meta: RequestMeta) {
    await withTenant(this.tenant, orgId, async (tx) => {
      const lead = await tx.lead.findFirst({ where: { id: leadId, organisationId: orgId } });
      if (!lead) throw new NotFoundException("Lead not found");
      await tx.lead.update({ where: { id: leadId }, data: { assignedUserId: assigneeId } });
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "leads.assigned", resourceType: "lead", resourceId: leadId,
      metadata: { assigneeId } as Prisma.InputJsonValue,
    }, meta);
  }

  async createList(orgId: string, userId: string, name: string, description: string | null, meta: RequestMeta) {
    const list = await withTenant(this.tenant, orgId, (tx) =>
      tx.leadList.create({ data: { organisationId: orgId, name, description } }),
    );
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "lead_lists.created", resourceType: "lead_list", resourceId: list.id,
    }, meta);
    return list;
  }

  async listLists(orgId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const lists = await tx.leadList.findMany({
        where: { organisationId: orgId },
        include: { _count: { select: { members: true } } },
        orderBy: { createdAt: "desc" },
      });
      return lists.map((l) => ({
        id: l.id,
        name: l.name,
        description: l.description,
        memberCount: l._count.members,
        createdAt: l.createdAt.toISOString(),
      }));
    });
  }

  async addListMembers(orgId: string, userId: string, listId: string, leadIds: string[], meta: RequestMeta) {
    const added = await withTenant(this.tenant, orgId, async (tx) => {
      const list = await tx.leadList.findFirst({ where: { id: listId, organisationId: orgId } });
      if (!list) throw new NotFoundException("Lead list not found");
      let count = 0;
      for (const leadId of leadIds) {
        const lead = await tx.lead.findFirst({ where: { id: leadId, organisationId: orgId } });
        if (!lead) continue;
        const existing = await tx.leadListMember.findUnique({
          where: { listId_leadId: { listId, leadId } },
        });
        if (existing) continue;
        await tx.leadListMember.create({ data: { listId, leadId } });
        count++;
      }
      return count;
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "lead_lists.members_added", resourceType: "lead_list", resourceId: listId,
      metadata: { added } as Prisma.InputJsonValue,
    }, meta);
    return { added };
  }

  /** CSV export of the tenant's leads (RLS-scoped). */
  async exportCsv(orgId: string): Promise<string> {
    const rows = await withTenant(this.tenant, orgId, (tx) =>
      tx.lead.findMany({
        where: { organisationId: orgId, deletedAt: null },
        include: { company: true },
        orderBy: { createdAt: "desc" },
        take: 10_000,
      }),
    );
    const header = "company_name,contact_name,email,phone,job_title,industry,location,company_size,status,score,source,created_at";
    const lines = rows.map((l) =>
      [
        l.company?.name ?? "",
        l.contactName ?? "",
        l.email ?? "",
        l.phone ?? "",
        l.jobTitle ?? "",
        l.company?.industry ?? "",
        l.company?.location ?? "",
        l.company?.companySize ?? "",
        l.status,
        l.score ?? "",
        l.source,
        l.createdAt.toISOString(),
      ]
        .map(csvEscape)
        .join(","),
    );
    return [header, ...lines].join("\n");
  }
}

function csvEscape(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
