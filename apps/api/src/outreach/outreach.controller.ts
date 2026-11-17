import { Body, Controller, Delete, Get, Param, Post, Query, Req } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import {
  CurrentMembership,
  CurrentUser,
  OrganisationScoped,
  Public,
  RequirePermissions,
  RequestMeta,
  extractRequestMeta,
} from "../common/decorators";
import { OutreachService } from "./outreach.service";
import {
  CampaignDto,
  ConsentDto,
  CreateTemplateDto,
  ListCampaignsQueryDto,
  ListConversationsQueryDto,
  ManualMessageDto,
  SuppressionDto,
  WebhookEmailDto,
} from "./outreach.dto";

@ApiTags("outreach")
@Controller()
@OrganisationScoped()
export class OutreachController {
  constructor(private readonly outreach: OutreachService) {}

  private meta(req: Request): RequestMeta {
    return extractRequestMeta(req);
  }

  // ----- Templates -----
  @Post("templates")
  @RequirePermissions("campaigns:write")
  async createTemplate(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CreateTemplateDto,
    @Req() req: Request,
  ) {
    return { data: await this.outreach.createTemplate(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Get("templates")
  @RequirePermissions("campaigns:read")
  async templates(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.outreach.listTemplates(m.organisationId) };
  }

  @Delete("templates/:id")
  @RequirePermissions("campaigns:write")
  async deleteTemplate(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.outreach.deleteTemplate(m.organisationId, user.id, id, this.meta(req));
    return { data: { success: true } };
  }

  // ----- Campaigns -----
  @Post("campaigns")
  @RequirePermissions("campaigns:write")
  async createCampaign(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CampaignDto,
    @Req() req: Request,
  ) {
    return { data: await this.outreach.createCampaign(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Get("campaigns")
  @RequirePermissions("campaigns:read")
  async campaigns(@CurrentMembership() m: { organisationId: string }, @Query() _q: ListCampaignsQueryDto) {
    return { data: await this.outreach.listCampaigns(m.organisationId) };
  }

  @Get("campaigns/:id")
  @RequirePermissions("campaigns:read")
  async campaign(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.outreach.campaignDetail(m.organisationId, id) };
  }

  @Post("campaigns/:id/launch")
  @RequirePermissions("campaigns:send")
  @ApiOperation({ summary: "Launch (creates approval request when the policy requires it)" })
  async launch(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    return { data: await this.outreach.launchCampaign(m.organisationId, user.id, id, this.meta(req)) };
  }

  @Post("campaigns/:id/pause")
  @RequirePermissions("campaigns:write")
  async pause(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.outreach.setCampaignStatus(m.organisationId, user.id, id, "PAUSED", this.meta(req));
    return { data: { success: true } };
  }

  @Post("campaigns/:id/resume")
  @RequirePermissions("campaigns:send")
  async resume(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.outreach.setCampaignStatus(m.organisationId, user.id, id, "RUNNING", this.meta(req));
    return { data: { success: true } };
  }

  @Post("campaigns/:id/cancel")
  @RequirePermissions("campaigns:write")
  async cancel(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.outreach.setCampaignStatus(m.organisationId, user.id, id, "CANCELLED", this.meta(req));
    return { data: { success: true } };
  }

  @Post("campaigns/:id/send-batch")
  @RequirePermissions("campaigns:send")
  @ApiOperation({ summary: "Process eligible sends for a RUNNING campaign" })
  async sendBatch(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
  ) {
    return { data: await this.outreach.sendCampaignBatch(m.organisationId, id, user.id) };
  }

  // ----- Conversations -----
  @Get("conversations")
  @RequirePermissions("conversations:read")
  async conversations(@CurrentMembership() m: { organisationId: string }, @Query() query: ListConversationsQueryDto) {
    return { data: await this.outreach.listConversations(m.organisationId, query) };
  }

  @Get("conversations/:id")
  @RequirePermissions("conversations:read")
  async conversation(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.outreach.conversationDetail(m.organisationId, id) };
  }

  @Post("conversations/:id/messages")
  @RequirePermissions("conversations:write")
  async manualReply(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: ManualMessageDto,
    @Req() req: Request,
  ) {
    return { data: await this.outreach.sendManualMessage(m.organisationId, user.id, id, dto.body, this.meta(req)) };
  }

  @Post("conversations/:id/close")
  @RequirePermissions("conversations:write")
  async close(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.outreach.setConversationStatus(m.organisationId, user.id, id, "CLOSED", this.meta(req));
    return { data: { success: true } };
  }

  @Post("conversations/:id/handoff")
  @RequirePermissions("conversations:write")
  async handoff(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.outreach.setConversationStatus(m.organisationId, user.id, id, "HANDOFF", this.meta(req));
    return { data: { success: true } };
  }

  // ----- Consent & suppression -----
  @Post("leads/:id/consent")
  @RequirePermissions("leads:write")
  @ApiOperation({ summary: "Record channel-specific consent evidence" })
  async consent(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: ConsentDto,
    @Req() req: Request,
  ) {
    return {
      data: await this.outreach.recordConsent(m.organisationId, user.id, id, dto.channel, dto.status, dto.source, this.meta(req)),
    };
  }

  @Post("suppressions")
  @RequirePermissions("leads:write")
  async suppression(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: SuppressionDto,
    @Req() req: Request,
  ) {
    await this.outreach.addSuppression(m.organisationId, user.id, dto.leadId ?? null, dto.email ?? null, dto.phone ?? null, dto.reason, dto.note ?? null, this.meta(req));
    return { data: { success: true } };
  }

  // ----- Sandbox helpers (explicitly labelled; dev/demo only) -----
  @Post("sandbox/outreach/simulate-reply")
  @RequirePermissions("campaigns:send")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "SANDBOX: simulate an inbound reply to test the funnel" })
  async simulateReply(
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: WebhookEmailDto,
    @Req() req: Request,
  ) {
    return {
      data: await this.outreach.processInboundReply(m.organisationId, dto, this.meta(req), null, true),
    };
  }
}

/** Public webhook route (org resolution happens via webhook mapping; the
 *  sandbox email webhook is org-scoped for now — real providers use
 *  credential-derived org mapping and signature verification). */
@ApiTags("webhooks")
@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly outreach: OutreachService) {}

  @Public()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Post("email")
  @ApiOperation({ summary: "Inbound email reply webhook (idempotent by externalId)" })
  async email(@Body() dto: WebhookEmailDto & { organisationId: string }) {
    if (!dto.organisationId) {
      return { statusCode: 400, message: "organisationId required for sandbox email webhook" };
    }
    return { data: await this.outreach.processInboundReply(dto.organisationId, dto, { ipAddress: undefined, userAgent: "webhook" }, null, false) };
  }
}
