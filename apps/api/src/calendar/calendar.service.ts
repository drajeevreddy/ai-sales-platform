import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";

const SLOT_MINUTES = 30;

@Injectable()
export class CalendarService {
  constructor(private readonly tenant: TenantPrismaService) {}

  /** Availability from the org's calendar connection busy events + working
   *  hours. Sandbox connection provides an empty busy calendar. */
  async availability(orgId: string, fromISO: string, toISO: string): Promise<{ provider: string; sandbox: boolean; slots: { startAt: string; endAt: string }[] }> {
    const from = new Date(fromISO);
    const to = new Date(toISO);
    if (isNaN(from.getTime()) || isNaN(to.getTime()) || to <= from) {
      throw new BadRequestException("Invalid from/to range");
    }

    const connection = await withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.calendarConnection.findUnique({
        where: { organisationId_provider: { organisationId: orgId, provider: "sandbox" } },
      });
      return existing ?? tx.calendarConnection.create({
        data: { organisationId: orgId, provider: "sandbox", status: "SANDBOX" },
      });
    });

    const busy = await withTenant(this.tenant, orgId, (tx) =>
      tx.calendarEvent.findMany({
        where: { connectionId: connection.id, busy: true, startAt: { lt: to }, endAt: { gt: from } },
      }),
    );

    const slots: { startAt: string; endAt: string }[] = [];
    const cursor = new Date(from);
    while (cursor < to && slots.length < 50) {
      const hour = cursor.getUTCHours();
      // Working hours: 09:00–17:00 UTC, Mon–Fri (tenant working-hours config lands with settings UI).
      const day = cursor.getUTCDay();
      if (hour >= 9 && hour < 17 && day >= 1 && day <= 5) {
        const end = new Date(cursor.getTime() + SLOT_MINUTES * 60 * 1000);
        const conflicts = busy.some((b) => b.startAt < end && b.endAt > cursor);
        if (!conflicts) {
          slots.push({ startAt: cursor.toISOString(), endAt: end.toISOString() });
        }
      }
      cursor.setUTCMinutes(cursor.getUTCMinutes() + SLOT_MINUTES);
    }
    return { provider: connection.provider, sandbox: connection.provider === "sandbox", slots };
  }

  /** Books a meeting after the slot is confirmed free (sandbox provider). */
  async bookMeeting(
    orgId: string,
    userId: string | null,
    input: { leadId?: string; callId?: string; title: string; startAt: string; endAt: string },
  ) {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    if (isNaN(startAt.getTime()) || isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestException("Invalid meeting times");
    }
    if (endAt.getTime() - startAt.getTime() > 4 * 3600 * 1000) {
      throw new BadRequestException("Meeting longer than 4 hours");
    }

    const availability = await this.availability(orgId, input.startAt, input.endAt);
    const { provider, sandbox } = availability;
    if (!sandbox) {
      throw new BadRequestException(`Provider "${provider}" requires credentials; sandbox mode active`);
    }
    // The requested slot must be one of the offered free slots (no double-booking).
    if (!availability.slots.some((s) => s.startAt === input.startAt)) {
      throw new BadRequestException("Requested slot is not available");
    }

    const meeting = await withTenant(this.tenant, orgId, async (tx) => {
      const connection = await tx.calendarConnection.findUniqueOrThrow({
        where: { organisationId_provider: { organisationId: orgId, provider: "sandbox" } },
      });
      // Idempotent external event id per slot.
      const providerEventId = `sbx_evt_${startAt.toISOString().slice(0, 16)}`;
      await tx.calendarEvent.upsert({
        where: { connectionId_externalId: { connectionId: connection.id, externalId: providerEventId } },
        create: { connectionId: connection.id, externalId: providerEventId, title: input.title, startAt, endAt, busy: true },
        update: { title: input.title },
      });
      const meeting = await tx.meeting.create({
        data: {
          organisationId: orgId,
          leadId: input.leadId,
          callId: input.callId,
          provider,
          providerEventId,
          title: input.title,
          startAt,
          endAt,
          status: "CONFIRMED",
          createdBy: userId,
        },
      });
      if (input.leadId) {
        const lead = await tx.lead.findFirst({ where: { id: input.leadId, organisationId: orgId } });
        if (lead) {
          await tx.lead.update({ where: { id: input.leadId }, data: { status: "MEETING_SCHEDULED", lastActivityAt: new Date() } });
          await tx.leadActivity.create({
            data: {
              organisationId: orgId,
              leadId: input.leadId,
              type: "meeting_booked",
              summary: `Meeting confirmed: ${input.title} at ${startAt.toISOString()} (sandbox calendar)`,
            },
          });
        }
      }
      return meeting;
    });
    return { ...meeting, sandbox: true };
  }

  async listMeetings(orgId: string, query: { from?: string; to?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 50));
    return withTenant(this.tenant, orgId, async (tx) => {
      const where: Prisma.MeetingWhereInput = {
        organisationId: orgId,
        ...(query.from || query.to
          ? {
              startAt: {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lte: new Date(query.to) } : {}),
              },
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.meeting.findMany({ where, orderBy: { startAt: "asc" }, skip: (page - 1) * pageSize, take: pageSize }),
        tx.meeting.count({ where }),
      ]);
      if (rows.length === 0 && page === 1) {
        const any = await tx.meeting.findFirst({ where: { organisationId: orgId } });
        if (!any) throw new NotFoundException("No meetings booked yet");
      }
      return {
        items: rows.map((m) => ({ ...m, startAt: m.startAt.toISOString(), endAt: m.endAt.toISOString(), createdAt: m.createdAt.toISOString() })),
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      };
    });
  }
}
