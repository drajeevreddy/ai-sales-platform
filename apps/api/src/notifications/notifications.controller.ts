import { Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { withTenant } from "@platform/db";
import {
  CurrentMembership,
  CurrentUser,
  OrganisationScoped,
  RequirePermissions,
} from "../common/decorators";
import { TenantPrismaService } from "../prisma/prisma.service";

@ApiTags("notifications")
@Controller("notifications")
@OrganisationScoped()
export class NotificationsController {
  constructor(private readonly tenant: TenantPrismaService) {}

  @Get()
  @RequirePermissions("org:read")
  async list(
    @CurrentMembership() m: { organisationId: string },
    @CurrentUser() user: { id: string },
    @Query("unread") unread?: string,
  ) {
    const rows = await withTenant(this.tenant, m.organisationId, (tx) =>
      tx.notification.findMany({
        where: {
          organisationId: m.organisationId,
          ...(unread === "1" ? { readAt: null } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    );
    return {
      data: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  @Post(":id/read")
  async read(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    await withTenant(this.tenant, m.organisationId, (tx) =>
      tx.notification.updateMany({ where: { id, organisationId: m.organisationId }, data: { readAt: new Date() } }),
    );
    return { data: { success: true } };
  }

  @Post("read-all")
  async readAll(@CurrentMembership() m: { organisationId: string }) {
    await withTenant(this.tenant, m.organisationId, (tx) =>
      tx.notification.updateMany({ where: { organisationId: m.organisationId, readAt: null }, data: { readAt: new Date() } }),
    );
    return { data: { success: true } };
  }
}
