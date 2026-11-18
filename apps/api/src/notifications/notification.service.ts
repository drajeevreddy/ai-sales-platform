import { Injectable } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";
import { EventsService } from "../events/events.service";

@Injectable()
export class NotificationService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly events: EventsService,
  ) {}

  async notify(
    orgId: string,
    input: { type: string; title: string; body?: string; userId?: string; metadata?: Record<string, unknown> },
  ): Promise<void> {
    const row = await withTenant(this.tenant, orgId, (tx) =>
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
    // Live push is best-effort; the REST endpoint remains the source of truth.
    this.events.publish(orgId, "notification.created", {
      id: row.id,
      type: row.type,
      title: row.title,
    });
  }
}
