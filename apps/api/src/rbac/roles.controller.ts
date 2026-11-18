import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { IsArray, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { ALL_PERMISSIONS, type Permission } from "@platform/config";
import { CurrentMembership, CurrentUser, OrganisationScoped, RequirePermissions, extractRequestMeta } from "../common/decorators";
import { RolesService } from "./roles.service";

class CreateRoleDto {
  @IsString() @MaxLength(60) name!: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsArray() @IsIn(ALL_PERMISSIONS, { each: true }) permissions!: Permission[];
}
class UpdateRoleDto {
  @IsOptional() @IsString() @MaxLength(60) name?: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string | null;
  @IsOptional() @IsArray() @IsIn(ALL_PERMISSIONS, { each: true }) permissions?: Permission[];
}
class AssignRoleDto {
  @IsOptional() @IsString() customRoleId?: string | null;
}

@ApiTags("rbac")
@Controller("organisations/current/roles")
@OrganisationScoped()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @RequirePermissions("settings:read")
  async list(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.roles.list(m.organisationId) };
  }

  @Get("permissions")
  @RequirePermissions("settings:read")
  permissions() {
    return { data: this.roles.availablePermissions() };
  }

  @Post()
  @RequirePermissions("settings:manage")
  async create(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CreateRoleDto,
    @Req() req: Request,
  ) {
    return { data: await this.roles.create(m.organisationId, user.id, dto.name, dto.description ?? null, dto.permissions, extractRequestMeta(req)) };
  }

  @Patch(":id")
  @RequirePermissions("settings:manage")
  async update(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Body() dto: UpdateRoleDto,
    @Req() req: Request,
  ) {
    return { data: await this.roles.update(m.organisationId, user.id, id, dto, extractRequestMeta(req)) };
  }

  @Delete(":id")
  @RequirePermissions("settings:manage")
  async remove(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    await this.roles.remove(m.organisationId, user.id, id, extractRequestMeta(req));
    return { data: { success: true } };
  }

  @Post("assign/:memberId")
  @RequirePermissions("members:manage")
  async assign(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("memberId") memberId: string,
    @Body() dto: AssignRoleDto,
    @Req() req: Request,
  ) {
    return { data: await this.roles.assign(m.organisationId, user.id, memberId, dto.customRoleId ?? null, extractRequestMeta(req)) };
  }
}
