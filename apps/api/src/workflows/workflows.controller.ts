import { Body, Controller, Get, Param, Post, Query, Req } from "@nestjs/common";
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
import { WorkflowEngine } from "./workflow.engine";
import { ApprovalsService } from "./approvals.service";
import { DecideDto, ListWorkflowsQueryDto, StartFunnelDto } from "./workflows.dto";

@ApiTags("workflows")
@Controller()
@OrganisationScoped()
export class WorkflowsController {
  constructor(
    private readonly engine: WorkflowEngine,
    private readonly approvals: ApprovalsService,
  ) {}

  private meta(req: Request): RequestMeta {
    return extractRequestMeta(req);
  }

  @Post("workflows/lead-funnel/start")
  @RequirePermissions("leads:write")
  @ApiOperation({ summary: "Start (or restart) the lead funnel workflow for a lead" })
  async startFunnel(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: StartFunnelDto,
    @Req() req: Request,
  ) {
    const execution = await this.engine.startLeadFunnel(m.organisationId, user.id, dto.leadId, this.meta(req));
    return { data: { id: execution.id, status: execution.status, currentStep: execution.currentStep } };
  }

  @Get("workflows")
  @RequirePermissions("org:read")
  async list(@CurrentMembership() m: { organisationId: string }, @Query() query: ListWorkflowsQueryDto) {
    return { data: await this.engine.list(m.organisationId, query) };
  }

  @Get("workflows/:id")
  @RequirePermissions("org:read")
  async detail(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.engine.detail(m.organisationId, id) };
  }

  @Post("workflows/:id/pause")
  @RequirePermissions("settings:manage")
  async pause(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    await this.engine.pause(m.organisationId, id);
    return { data: { success: true } };
  }

  @Post("workflows/:id/resume")
  @RequirePermissions("settings:manage")
  async resume(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    await this.engine.resume(m.organisationId, id);
    return { data: { success: true } };
  }

  @Post("workflows/:id/cancel")
  @RequirePermissions("settings:manage")
  async cancel(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    await this.engine.cancel(m.organisationId, id);
    return { data: { success: true } };
  }

  @Post("workflows/tick")
  @ApiOperation({ summary: "Process due timers now (also runs automatically every 30s)" })
  async tick() {
    const processed = await this.engine.tick();
    return { data: { processed } };
  }

  // ----- Approvals -----
  @Get("approvals")
  @RequirePermissions("approvals:read")
  async approvalsList(@CurrentMembership() m: { organisationId: string }, @Query() query: ListWorkflowsQueryDto & { approvalStatus?: string }) {
    return { data: await this.approvals.list(m.organisationId, { status: query.approvalStatus, page: query.page, pageSize: query.pageSize }) };
  }

  @Get("approvals/:id")
  @RequirePermissions("approvals:read")
  async approvalDetail(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.approvals.detail(m.organisationId, id) };
  }

  @Post("approvals/:id/decide")
  @RequirePermissions("approvals:decide")
  @ApiOperation({ summary: "Approve or reject; resumes the workflow when approved" })
  async decide(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: DecideDto,
    @Req() req: Request,
  ) {
    return {
      data: await this.approvals.decide(m.organisationId, user.id, id, dto.decision, dto.comment ?? null, this.meta(req)),
    };
  }
}
