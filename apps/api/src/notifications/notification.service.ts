import { Injectable } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";

@Injectable()
export class NotificationService {
  constructor(private readonly tenant: TenantPrismaService) {}

  async notify(
    orgId: string,
    input: { type: string; title: string; body?: string; userId?: string; metadata?: Record<string, unknown> },
  ): Promise<void> {
    await withTenant(this.tenant, orgId, (tx) =>
      tx.notification.create({
        data: {
          organisationId: orgId,
          type: input.type,
          title: input.title,
          body: input.body,
          userId: input.userId,
          ...(input.metadata ? { metadata: input.metadata as Prisma.InputJsonValue } : {}),
        },
      }),
    );
  }
}
