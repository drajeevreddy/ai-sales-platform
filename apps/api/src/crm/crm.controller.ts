import { Body, Controller, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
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
import { CrmService } from "./crm.service";
import {
  AddConnectionDto,
  CreateDealDto,
  CreateTaskDto,
  DealsQueryDto,
  ExternalRecordsQueryDto,
  PipelineStageDto,
  SyncDto,
  SyncJobsQueryDto,
  TasksQueryDto,
  UpdateDealDto,
  UpdateTaskDto,
} from "./crm.dto";

@ApiTags("crm")
@Controller()
@OrganisationScoped()
export class CrmController {
  constructor(private readonly crm: CrmService) {}

  private meta(req: Request): RequestMeta {
    return extractRequestMeta(req);
  }

  @Get("crm/connections")
  @RequirePermissions("crm:read")
  async connections(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.crm.listConnections(m.organisationId) };
  }

  @Post("crm/connections")
  @RequirePermissions("crm:manage")
  async addConnection(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: AddConnectionDto,
    @Req() req: Request,
  ) {
    return { data: await this.crm.addConnection(m.organisationId, user.id, dto.provider, this.meta(req)) };
  }

  @Post("crm/connections/:id/test")
  @RequirePermissions("crm:manage")
  @ApiOperation({ summary: "Connection test (credential-backed or sandbox)" })
  async test(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.crm.testConnection(m.organisationId, id) };
  }

  @Post("crm/sync")
  @RequirePermissions("crm:manage")
  @ApiOperation({ summary: "Sync one entity to the CRM (idempotent upsert)" })
  async sync(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: SyncDto,
    @Req() req: Request,
  ) {
    const connections = await this.crm.listConnections(m.organisationId);
    const connection = connections.connections.find((c) => c.status === "SANDBOX" || c.status === "CONNECTED");
    if (!connection) {
      return { data: { error: "no_connection", message: "Add a CRM connection first (sandbox or credential-backed)." } };
    }
    return {
      data: await this.crm.syncEntity(
        m.organisationId,
        user.id,
        dto.entityType as "contact",
        dto.entityId,
        connection.id,
        dto.resolution ?? "CRM_WINS",
        this.meta(req),
      ),
    };
  }

  @Get("crm/sync-jobs")
  @RequirePermissions("crm:read")
  async syncJobs(@CurrentMembership() m: { organisationId: string }, @Query() query: SyncJobsQueryDto) {
    return { data: await this.crm.listSyncJobs(m.organisationId, query) };
  }

  @Post("crm/sync-jobs/:id/retry")
  @RequirePermissions("crm:manage")
  async retry(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    return { data: await this.crm.retrySyncJob(m.organisationId, user.id, id, this.meta(req)) };
  }

  @Get("crm/external-records")
  @RequirePermissions("crm:read")
  async externalRecords(@CurrentMembership() m: { organisationId: string }, @Query() query: ExternalRecordsQueryDto) {
    return { data: await this.crm.listExternalRecords(m.organisationId, query) };
  }

  @Get("crm/pipeline-stages")
  @RequirePermissions("crm:read")
  async stages(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.crm.listStages(m.organisationId) };
  }

  @Post("crm/pipeline-stages")
  @RequirePermissions("crm:manage")
  async addStage(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: PipelineStageDto,
    @Req() req: Request,
  ) {
    return { data: await this.crm.addStage(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Get("deals")
  @RequirePermissions("crm:read")
  async deals(@CurrentMembership() m: { organisationId: string }, @Query() query: DealsQueryDto) {
    return { data: await this.crm.listDeals(m.organisationId, query) };
  }

  @Post("deals")
  @RequirePermissions("crm:manage")
  async createDeal(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CreateDealDto,
    @Req() req: Request,
  ) {
    return { data: await this.crm.createDeal(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Patch("deals/:id")
  @RequirePermissions("crm:manage")
  async updateDeal(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: UpdateDealDto,
    @Req() req: Request,
  ) {
    return { data: await this.crm.updateDeal(m.organisationId, user.id, id, dto, this.meta(req)) };
  }

  @Get("tasks")
  @RequirePermissions("org:read")
  async tasks(@CurrentMembership() m: { organisationId: string }, @Query() query: TasksQueryDto) {
    return { data: await this.crm.listTasks(m.organisationId, query) };
  }

  @Post("tasks")
  @RequirePermissions("org:read")
  async createTask(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CreateTaskDto,
    @Req() req: Request,
  ) {
    return { data: await this.crm.createTask(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Patch("tasks/:id")
  @RequirePermissions("org:read")
  async updateTask(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: UpdateTaskDto,
    @Req() req: Request,
  ) {
    return { data: await this.crm.updateTask(m.organisationId, user.id, id, dto, this.meta(req)) };
  }
}
