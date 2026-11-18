import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ALL_PERMISSIONS, Permission } from "@platform/config";
import { Prisma, withTenant } from "@platform/db";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RequestMeta } from "../common/decorators";

/** Per-organisation custom roles (ADR-0005). System roles keep their fixed matrix;
 *  assigning a customRoleId to a member replaces that matrix with the role's
 *  explicit permission set (PermissionsGuard reads it from the membership). */
@Injectable()
export class RolesService {
  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(orgId: string) {
    const rows = await withTenant(this.tenant, orgId, (tx) =>
      tx.role.findMany({
        where: { organisationId: orgId },
        include: { permissions: { include: { permission: true } } },
        orderBy: { createdAt: "asc" },
      }),
    );
    // Membership rows are platform-scoped (ADR-0002); count them with an
    // explicit organisation filter rather than joining across trust boundaries.
    const counts = await this.platform.organisationMember.groupBy({
      by: ["customRoleId"],
      where: { organisationId: orgId, customRoleId: { not: null } },
      _count: { _all: true },
    });
    const countByRole = new Map(
      counts.map((c) => [c.customRoleId as string, c._count._all]),
    );
    return rows.map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      permissions: role.permissions.map((p) => p.permission.name),
      memberCount: countByRole.get(role.id) ?? 0,
      createdAt: role.createdAt.toISOString(),
    }));
  }

  /** The permission vocabulary is code-owned; catalog rows are created on demand
   *  when a role is saved (see attachPermissions). */
  availablePermissions(): Permission[] {
    return ALL_PERMISSIONS;
  }

  async create(orgId: string, userId: string, name: string, description: string | null, permissions: Permission[], meta: RequestMeta) {
    this.validatePermissions(permissions);
    return withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.role.findUnique({ where: { organisationId_name: { organisationId: orgId, name } } });
      if (existing) throw new ConflictException("A role with this name already exists");
      const role = await tx.role.create({ data: { organisationId: orgId, name, description } });
      await this.attachPermissions(tx, role.id, permissions);
      await this.audit.recordForOrg(
        orgId,
        { actorType: "USER", actorUserId: userId, action: "roles.created", resourceType: "role", resourceId: role.id, metadata: { name, permissions } as Prisma.InputJsonValue },
        meta,
      );
      return role;
    });
  }

  async update(orgId: string, userId: string, roleId: string, dto: { name?: string; description?: string | null; permissions?: Permission[] }, meta: RequestMeta) {
    if (dto.permissions) this.validatePermissions(dto.permissions);
    await withTenant(this.tenant, orgId, async (tx) => {
      const role = await tx.role.findFirst({ where: { id: roleId, organisationId: orgId } });
      if (!role) throw new NotFoundException("Role not found");
      await tx.role.update({
        where: { id: roleId },
        data: { ...(dto.name ? { name: dto.name } : {}), ...(dto.description !== undefined ? { description: dto.description } : {}) },
      });
      if (dto.permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId } });
        await this.attachPermissions(tx, roleId, dto.permissions);
      }
      await this.audit.recordForOrg(
        orgId,
        { actorType: "USER", actorUserId: userId, action: "roles.updated", resourceType: "role", resourceId: roleId, metadata: dto as Prisma.InputJsonValue },
        meta,
      );
    });
    return { success: true };
  }

  async remove(orgId: string, userId: string, roleId: string, meta: RequestMeta) {
    const role = await withTenant(this.tenant, orgId, (tx) =>
      tx.role.findFirst({ where: { id: roleId, organisationId: orgId } }),
    );
    if (!role) throw new NotFoundException("Role not found");
    // Membership rows are platform-scoped: check the assignment before deleting.
    if ((await this.platform.organisationMember.count({ where: { organisationId: orgId, customRoleId: roleId } })) > 0) {
      throw new ConflictException("Reassign members before deleting this role");
    }
    await withTenant(this.tenant, orgId, async (tx) => {
      await tx.role.delete({ where: { id: roleId } });
      await this.audit.recordForOrg(
        orgId,
        { actorType: "USER", actorUserId: userId, action: "roles.deleted", resourceType: "role", resourceId: roleId },
        meta,
      );
    });
  }

  async assign(orgId: string, userId: string, memberId: string, customRoleId: string | null, meta: RequestMeta) {
    const member = await this.platform.organisationMember.findFirst({
      where: { id: memberId, organisationId: orgId },
    });
    if (!member) throw new NotFoundException("Member not found");
    if (member.role === "OWNER") throw new BadRequestException("The OWNER role cannot be replaced by a custom role");
    if (customRoleId) {
      const role = await withTenant(this.tenant, orgId, (tx) =>
        tx.role.findFirst({ where: { id: customRoleId, organisationId: orgId } }),
      );
      if (!role) throw new NotFoundException("Role not found");
    }
    await this.platform.organisationMember.update({ where: { id: memberId }, data: { customRoleId } });
    await this.audit.recordForOrg(
      orgId,
      {
        actorType: "USER",
        actorUserId: userId,
        action: "roles.assigned",
        resourceType: "membership",
        resourceId: memberId,
        metadata: { customRoleId } as Prisma.InputJsonValue,
      },
      meta,
    );
    return { success: true };
  }

  private validatePermissions(permissions: string[]) {
    const allowed = new Set<string>(ALL_PERMISSIONS);
    for (const p of permissions) {
      if (!allowed.has(p)) throw new BadRequestException(`Unknown permission: ${p}`);
    }
  }

  private async attachPermissions(tx: Prisma.TransactionClient, roleId: string, permissions: Permission[]) {
    for (const name of permissions) {
      // The catalog is global and idempotent: create on first use so a fresh
      // organisation does not depend on another module having seeded it.
      const permission = await this.platform.permission.upsert({
        where: { name },
        create: { name },
        update: {},
      });
      await tx.rolePermission.create({ data: { roleId, permissionId: permission.id } });
    }
  }
}
