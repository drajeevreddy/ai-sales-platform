import { Body, Controller, Get, Param, Post, Put, Query, Req } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import {
  CurrentMembership,
  CurrentUser,
  OrganisationScoped,
  RequirePermissions,
  RequestMeta,
  extractRequestMeta,
} from "../common/decorators";
import { VoiceService } from "./voice.service";
import { CalendarService } from "../calendar/calendar.service";
import { CallDto, AvailabilityQueryDto, MeetingsQueryDto, BookMeetingDto, UpdateVoiceAgentDto, ListCallsQueryDto } from "./voice.dto";

@ApiTags("voice")
@Controller()
@OrganisationScoped()
export class VoiceController {
  constructor(
    private readonly voice: VoiceService,
    private readonly calendar: CalendarService,
  ) {}

  private meta(req: Request): RequestMeta {
    return extractRequestMeta(req);
  }

  @Get("voice-agent")
  @RequirePermissions("calls:read")
  async config(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.voice.getConfig(m.organisationId) };
  }

  @Put("voice-agent")
  @RequirePermissions("settings:manage")
  async updateConfig(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: UpdateVoiceAgentDto,
    @Req() req: Request,
  ) {
    return {
      data: await this.voice.updateConfig(
        m.organisationId,
        user.id,
        {
          displayName: dto.displayName,
          qualificationScript: dto.qualificationScript,
          callingHours: dto.callingHours,
          discloseAi: dto.discloseAi,
          provider: dto.provider,
          agentId: dto.agentId,
          fromNumberId: dto.fromNumberId,
        },
        this.meta(req),
      ),
    };
  }

  @Post("calls")
  @RequirePermissions("calls:write")
  @ApiOperation({ summary: "Start an AI voice call (eligibility + consent checked; sandbox lifecycle)" })
  async startCall(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CallDto,
    @Req() req: Request,
  ) {
    return { data: await this.voice.startCall(m.organisationId, user.id, dto.leadId, this.meta(req)) };
  }

  @Get("calls")
  @RequirePermissions("calls:read")
  async list(@CurrentMembership() m: { organisationId: string }, @Query() query: ListCallsQueryDto) {
    return { data: await this.voice.list(m.organisationId, query) };
  }

  @Get("calls/:id")
  @RequirePermissions("calls:read")
  async detail(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.voice.detail(m.organisationId, id) };
  }

  @Post("calls/:id/handoff")
  @RequirePermissions("calls:write")
  async handoff(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.voice.handoff(m.organisationId, user.id, id, this.meta(req));
    return { data: { success: true } };
  }

  @Post("sandbox/calls/simulate")
  @RequirePermissions("calls:write")
  @ApiOperation({ summary: "SANDBOX: create a completed call with a chosen outcome" })
  async simulate(
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CallDto & { outcome?: string; answers?: Record<string, string>; durationSec?: number },
  ) {
    return { data: await this.voice.simulateCall(m.organisationId, dto.leadId, dto) };
  }

  // ----- Calendar -----
  @Get("calendar/availability")
  @RequirePermissions("org:read")
  async availability(@CurrentMembership() m: { organisationId: string }, @Query() query: AvailabilityQueryDto) {
    return { data: await this.calendar.availability(m.organisationId, query.from, query.to) };
  }

  @Post("meetings")
  @RequirePermissions("org:read")
  async book(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: BookMeetingDto,
  ) {
    return {
      data: await this.calendar.bookMeeting(m.organisationId, user.id, {
        leadId: dto.leadId,
        callId: dto.callId,
        title: dto.title,
        startAt: dto.startAt,
        endAt: dto.endAt,
      }),
    };
  }

  @Get("meetings")
  @RequirePermissions("org:read")
  async meetings(@CurrentMembership() m: { organisationId: string }, @Query() query: MeetingsQueryDto) {
    return { data: await this.calendar.listMeetings(m.organisationId, query) };
  }
}
