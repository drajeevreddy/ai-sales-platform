import { Controller, MessageEvent, Query, Sse, UnauthorizedException, BadRequestException } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Observable, interval, map, merge } from "rxjs";
import { CurrentUser } from "../common/decorators";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService, type LiveEvent } from "./events.service";

const HEARTBEAT_MS = 25_000;

/**
 * Server-Sent Events feed for the dashboard.
 *
 * EventSource cannot send custom headers, so organisation selection comes from
 * the `organisationId` query parameter. That value is NOT trusted: it is
 * verified against the authenticated user's membership before any stream is
 * opened, exactly like the X-Organisation-Id header path.
 */
@ApiTags("events")
@Controller("events")
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly prisma: PrismaService,
  ) {}

  // @Sse (not @Get) is required: Nest only streams an Observable when the route
  // is marked as an SSE handler. A plain @Get awaits the observable's last value,
  // so a long-lived stream would hang before any headers are written.
  @Sse("stream")
  @ApiOperation({ summary: "Server-Sent Events stream of this organisation's updates" })
  async stream(
    @CurrentUser() user: { id: string },
    @Query("organisationId") organisationId?: string,
  ): Promise<Observable<MessageEvent>> {
    if (!organisationId || !/^[0-9a-f-]{36}$/i.test(organisationId)) {
      throw new BadRequestException("organisationId query parameter is required");
    }
    const membership = await this.prisma.organisationMember.findUnique({
      where: { organisationId_userId: { organisationId, userId: user.id } },
      include: { organisation: true },
    });
    if (!membership || membership.organisation.deletedAt) {
      throw new UnauthorizedException("Not a member of this organisation");
    }

    const live$ = this.events.streamFor(organisationId).pipe(
      map((event: LiveEvent) => ({ type: event.type, data: event })),
    );
    const heartbeat$ = interval(HEARTBEAT_MS).pipe(
      map(() => ({ type: "ping", data: { at: new Date().toISOString() } })),
    );

    // The stream ends when the response closes (Nest unsubscribes), which also
    // releases the bus subscription.
    return merge(live$, heartbeat$);
  }
}
