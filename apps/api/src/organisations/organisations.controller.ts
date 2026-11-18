import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import {
  CurrentMembership,
  CurrentUser,
  OrganisationScoped,
  RequirePermissions,
  type RequestMeta,
  extractRequestMeta,
} from "../common/decorators";
import { Paginated, type MembershipDto } from "@platform/shared-types";
import { OrganisationsService } from "./organisations.service";
import { ExportService, toJsonSafe } from "./export.service";
import { AcceptInvitationDto, CreateOrganisationDto, DeleteOrganisationDto, InviteMemberDto, ListAuditQueryDto, UpdateMemberDto } from "./organisations.dto";

function toMembershipDto(m: {
  organisationId: string;
  organisation: { name: string; slug: string; plan: string };
  role: string;
}): MembershipDto {
  return {
    organisationId: m.organisationId,
    organisationName: m.organisation.name,
    organisationSlug: m.organisation.slug,
    plan: m.organisation.plan,
    role: m.role,
  };
}

@ApiTags("organisations")
@Controller("organisations")
export class OrganisationsController {
  constructor(
    private readonly orgs: OrganisationsService,
    private readonly exports: ExportService,
  ) {}

  private meta(req: Request): RequestMeta {
    return extractRequestMeta(req);
  }

  @OrganisationScoped()
  @RequirePermissions("org:read")
  @Get("current/export")
  @ApiOperation({ summary: "Download a JSON export of all organisation data (secrets excluded)" })
  async export(@CurrentMembership() membership: { organisationId: string }) {
    return { data: toJsonSafe(await this.exports.exportOrganisation(membership.organisationId)) };
  }

  @OrganisationScoped()
  @RequirePermissions("org:manage")
  @Post("current/deletion-request")
  @ApiOperation({ summary: "Schedule organisation deletion after a 14-day grace period (OWNER only)" })
  async requestDeletion(
    @CurrentMembership() membership: { organisationId: string; role: string },
    @CurrentUser() user: { id: string },
    @Body() dto: DeleteOrganisationDto,
    @Req() req: Request,
  ) {
    return {
      data: await this.orgs.requestDeletion(
        membership.organisationId,
        { id: user.id, role: membership.role },
        dto.confirmation,
        this.meta(req),
      ),
    };
  }

  @OrganisationScoped()
  @RequirePermissions("org:manage")
  @Delete("current/deletion-request")
  @ApiOperation({ summary: "Cancel a pending organisation deletion" })
  async cancelDeletion(
    @CurrentMembership() membership: { organisationId: string },
    @CurrentUser() user: { id: string },
    @Req() req: Request,
  ) {
    return { data: await this.orgs.cancelDeletion(membership.organisationId, { id: user.id }, this.meta(req)) };
  }

  @Post()
  @ApiOperation({ summary: "Create a new organisation (caller becomes OWNER)" })
  async create(@CurrentUser() user: { id: string }, @Body() dto: CreateOrganisationDto, @Req() req: Request) {
    const memberships = await this.orgs.create(user.id, dto, this.meta(req));
    return { data: { memberships } };
  }

  @Get()
  @ApiOperation({ summary: "List my organisation memberships" })
  async listMine(@CurrentUser() user: { id: string }) {
    const rows = await this.orgs.listMine(user.id);
    return { data: rows.map(toMembershipDto) };
  }

  @OrganisationScoped()
  @RequirePermissions("org:read")
  @Get("current")
  @ApiOperation({ summary: "Summary of the organisation addressed by X-Organisation-Id" })
  async summary(@CurrentMembership() membership: { organisationId: string }) {
    return { data: await this.orgs.getSummary(membership.organisationId) };
  }

  @OrganisationScoped()
  @RequirePermissions("members:read")
  @Get("current/members")
  async members(@CurrentMembership() membership: { organisationId: string }) {
    return { data: await this.orgs.listMembers(membership.organisationId) };
  }

  @OrganisationScoped()
  @RequirePermissions("members:manage")
  @Patch("current/members/:memberId")
  async updateMember(
    @CurrentMembership() membership: { organisationId: string; role: string },
    @CurrentUser() user: { id: string },
    @Param("memberId") memberId: string,
    @Body() dto: UpdateMemberDto,
    @Req() req: Request,
  ) {
    await this.orgs.updateMemberRole(
      membership.organisationId,
      { id: user.id, role: membership.role },
      memberId,
      dto,
      this.meta(req),
    );
    return { data: { success: true } };
  }

  @OrganisationScoped()
  @RequirePermissions("members:manage")
  @Delete("current/members/:memberId")
  async removeMember(
    @CurrentMembership() membership: { organisationId: string; role: string },
    @CurrentUser() user: { id: string },
    @Param("memberId") memberId: string,
    @Req() req: Request,
  ) {
    await this.orgs.removeMember(
      membership.organisationId,
      { id: user.id, role: membership.role },
      memberId,
      this.meta(req),
    );
    return { data: { success: true } };
  }

  @OrganisationScoped()
  @RequirePermissions("invitations:manage")
  @Post("current/invitations")
  async invite(
    @CurrentMembership() membership: { organisationId: string },
    @CurrentUser() user: { id: string },
    @Body() dto: InviteMemberDto,
    @Req() req: Request,
  ) {
    const result = await this.orgs.createInvitation(
      membership.organisationId,
      user.id,
      dto,
      this.meta(req),
    );
    // NOTE: email delivery of the invite token awaits an email provider (TASKS.md).
    return { data: result };
  }

  @OrganisationScoped()
  @RequirePermissions("invitations:manage")
  @Get("current/invitations")
  async invitations(@CurrentMembership() membership: { organisationId: string }) {
    const rows = await this.orgs.listInvitations(membership.organisationId);
    return {
      data: rows.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        createdAt: i.createdAt.toISOString(),
        expiresAt: i.expiresAt.toISOString(),
      })),
    };
  }

  @OrganisationScoped()
  @RequirePermissions("invitations:manage")
  @Delete("current/invitations/:invitationId")
  async revokeInvitation(
    @CurrentMembership() membership: { organisationId: string },
    @CurrentUser() user: { id: string },
    @Param("invitationId") invitationId: string,
    @Req() req: Request,
  ) {
    await this.orgs.revokeInvitation(membership.organisationId, user.id, invitationId, this.meta(req));
    return { data: { success: true } };
  }

  @HttpCode(200)
  @Post("invitations/accept")
  @ApiOperation({ summary: "Accept an invitation token (must be signed in as the invited email)" })
  async accept(@CurrentUser() user: { id: string }, @Body() dto: AcceptInvitationDto, @Req() req: Request) {
    return { data: await this.orgs.acceptInvitation(user.id, dto.token, this.meta(req)) };
  }

  @OrganisationScoped()
  @RequirePermissions("audit:read")
  @Get("current/audit-logs")
  async auditLogs(
    @CurrentMembership() membership: { organisationId: string },
    @Query() query: ListAuditQueryDto,
  ): Promise<{ data: Paginated<unknown> }> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const { items, total } = await this.orgs.listAuditLogs(membership.organisationId, page, pageSize);
    return {
      data: {
        items,
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      },
    };
  }
}
