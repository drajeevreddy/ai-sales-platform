import { Body, Controller, Delete, Get, Param, Post, Put, Req } from "@nestjs/common";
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
import { BusinessService } from "./business.service";
import {
  ApprovalPoliciesDto,
  BusinessProfileDto,
  GoalsDto,
  IcpDto,
  KnowledgeDto,
  ServiceDto,
} from "./business.dto";

@ApiTags("business")
@Controller("business")
@OrganisationScoped()
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  private meta(req: Request): RequestMeta {
    return extractRequestMeta(req);
  }

  @Get()
  @RequirePermissions("settings:read")
  @ApiOperation({ summary: "Business configuration bundle" })
  async get(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.business.get(m.organisationId) };
  }

  @Put("profile")
  @RequirePermissions("settings:manage")
  async profile(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: BusinessProfileDto,
    @Req() req: Request,
  ) {
    return { data: await this.business.upsertProfile(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Put("icp")
  @RequirePermissions("settings:manage")
  async icp(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: IcpDto,
    @Req() req: Request,
  ) {
    return { data: await this.business.upsertIcp(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Put("goals")
  @RequirePermissions("settings:manage")
  async goals(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: GoalsDto,
    @Req() req: Request,
  ) {
    return { data: await this.business.upsertGoals(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Post("services")
  @RequirePermissions("settings:manage")
  async addService(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: ServiceDto,
    @Req() req: Request,
  ) {
    return { data: await this.business.addService(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Delete("services/:id")
  @RequirePermissions("settings:manage")
  async deleteService(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.business.deleteService(m.organisationId, user.id, id, this.meta(req));
    return { data: { success: true } };
  }

  @Put("approval-policies")
  @RequirePermissions("settings:manage")
  async approvalPolicies(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: ApprovalPoliciesDto,
    @Req() req: Request,
  ) {
    return { data: await this.business.setApprovalPolicies(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Post("knowledge")
  @RequirePermissions("settings:manage")
  async knowledge(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: KnowledgeDto,
    @Req() req: Request,
  ) {
    return { data: await this.business.addKnowledge(m.organisationId, user.id, dto, this.meta(req)) };
  }

  @Post("onboarding/complete")
  @RequirePermissions("settings:manage")
  async completeOnboarding(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Req() req: Request,
  ) {
    return { data: await this.business.completeOnboarding(m.organisationId, user.id, this.meta(req)) };
  }
}
