import { Body, Controller, Get, Param, Post, Query, Req, Res } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import {
  CurrentMembership,
  CurrentUser,
  OrganisationScoped,
  RequirePermissions,
  RequestMeta,
  extractRequestMeta,
} from "../common/decorators";
import { LeadsService, ImportRow } from "./leads.service";
import { ImportLeadsDto, AssignLeadDto, CreateLeadListDto, AddListMembersDto, ListLeadsQueryDto } from "./leads.dto";

@ApiTags("leads")
@Controller()
@OrganisationScoped()
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  private meta(req: Request): RequestMeta {
    return extractRequestMeta(req);
  }

  @Post("leads/import")
  @RequirePermissions("leads:write")
  @ApiOperation({ summary: "Import lead rows with normalisation and dedupe" })
  async import(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: ImportLeadsDto,
    @Req() req: Request,
  ) {
    return {
      data: await this.leads.import(
        m.organisationId,
        user.id,
        dto.rows as ImportRow[],
        dto.sourceLabel ?? "csv_import",
        this.meta(req),
      ),
    };
  }

  @Get("leads")
  @RequirePermissions("leads:read")
  async list(@CurrentMembership() m: { organisationId: string }, @Query() query: ListLeadsQueryDto) {
    return { data: await this.leads.list(m.organisationId, query) };
  }

  @Get("leads/export")
  @RequirePermissions("leads:read")
  async exportCsv(@CurrentMembership() m: { organisationId: string }, @Res() res: Response) {
    const csv = await this.leads.exportCsv(m.organisationId);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=leads.csv");
    res.send(csv);
  }

  @Get("leads/:id")
  @RequirePermissions("leads:read")
  async detail(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.leads.detail(m.organisationId, id) };
  }

  @Post("leads/:id/qualify")
  @RequirePermissions("leads:write")
  @ApiOperation({ summary: "Run the Lead Generation Agent qualification for this lead" })
  async qualify(@CurrentMembership() m: { organisationId: string }, @Param("id") id: string) {
    return { data: await this.leads.qualify(m.organisationId, id) };
  }

  @Post("leads/:id/assign")
  @RequirePermissions("leads:write")
  async assign(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: AssignLeadDto,
    @Req() req: Request,
  ) {
    await this.leads.assign(m.organisationId, user.id, id, dto.userId ?? null, this.meta(req));
    return { data: { success: true } };
  }

  @Post("lead-lists")
  @RequirePermissions("leads:write")
  async createList(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CreateLeadListDto,
    @Req() req: Request,
  ) {
    return {
      data: await this.leads.createList(m.organisationId, user.id, dto.name, dto.description ?? null, this.meta(req)),
    };
  }

  @Get("lead-lists")
  @RequirePermissions("leads:read")
  async lists(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.leads.listLists(m.organisationId) };
  }

  @Post("lead-lists/:id/members")
  @RequirePermissions("leads:write")
  async addMembers(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: AddListMembersDto,
    @Req() req: Request,
  ) {
    return { data: await this.leads.addListMembers(m.organisationId, user.id, id, dto.leadIds, this.meta(req)) };
  }
}
