import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { TokenService } from "../auth/token.service";
import { AuthService } from "../auth/auth.service";
import { RequestMeta } from "../common/decorators";
import { CreateOrganisationDto, type InviteMemberDto, type UpdateMemberDto } from "./organisations.dto";

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

const INVITATION_TTL_DAYS = 7;

@Injectable()
export class OrganisationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tokens: TokenService,
    private readonly auth: AuthService,
  ) {}

  create(userId: string, dto: CreateOrganisationDto, meta: RequestMeta) {
    return this.auth.createOrganisationForUser(userId, dto.name, meta);
  }

  listMine(userId: string) {
    return this.prisma.organisationMember.findMany({
      where: { userId, organisation: { deletedAt: null } },
      include: { organisation: true },
      orderBy: { createdAt: "asc" },
    });
  }

  async getSummary(organisationId: string) {
    const org = await this.prisma.organisation.findUniqueOrThrow({
      where: { id: organisationId },
      include: { _count: { select: { members: true } } },
    });
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      plan: org.plan,
      memberCount: org._count.members,
      createdAt: org.createdAt.toISOString(),
      deletionRequestedAt: org.deletionRequestedAt?.toISOString() ?? null,
    };
  }

  async listMembers(organisationId: string) {
    const rows = await this.prisma.organisationMember.findMany({
      where: { organisationId },
      include: {
        user: { select: { id: true, name: true, email: true, status: true } },
        customRole: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      status: m.user.status,
      createdAt: m.createdAt.toISOString(),
      customRole: m.customRole,
    }));
  }

  async updateMemberRole(
    organisationId: string,
    actor: { id: string; role: string },
    memberId: string,
    dto: UpdateMemberDto,
    meta: RequestMeta,
  ) {
    const member = await this.getMemberOrThrow(organisationId, memberId);

    if (member.role === "OWNER" && actor.role !== "OWNER") {
      throw new ForbiddenException("Only an OWNER can change an OWNER's role");
    }
    if (member.role === "OWNER" && member.userId === actor.id) {
      const ownerCount = await this.prisma.organisationMember.count({
        where: { organisationId, role: "OWNER" },
      });
      if (ownerCount <= 1) throw new ForbiddenException("An organisation must keep at least one OWNER");
    }

    const updated = await this.prisma.organisationMember.update({
      where: { id: memberId },
      data: { role: dto.role },
    });
    await this.audit.recordForOrg(
      organisationId,
      {
        actorType: "USER",
        actorUserId: actor.id,
        action: "members.role_changed",
        resourceType: "membership",
        resourceId: memberId,
        metadata: { from: member.role, to: dto.role, targetUserId: member.userId },
      },
      meta,
    );
    return updated;
  }

  async removeMember(
    organisationId: string,
    actor: { id: string; role: string },
    memberId: string,
    meta: RequestMeta,
  ) {
    const member = await this.getMemberOrThrow(organisationId, memberId);
    if (member.role === "OWNER" && actor.role !== "OWNER") {
      throw new ForbiddenException("Only an OWNER can remove an OWNER");
    }
    if (member.role === "OWNER" && member.userId === actor.id) {
      const ownerCount = await this.prisma.organisationMember.count({
        where: { organisationId, role: "OWNER" },
      });
      if (ownerCount <= 1) throw new ForbiddenException("Cannot remove the last OWNER");
    }

    await this.prisma.organisationMember.delete({ where: { id: memberId } });
    // Removing a member must end their access: revoke all their sessions.
    await this.tokens.revokeAllForUser(member.userId);
    await this.audit.recordForOrg(
      organisationId,
      {
        actorType: "USER",
        actorUserId: actor.id,
        action: "members.removed",
        resourceType: "membership",
        resourceId: memberId,
        metadata: { targetUserId: member.userId, role: member.role },
      },
      meta,
    );
  }

  async createInvitation(
    organisationId: string,
    actorId: string,
    dto: InviteMemberDto,
    meta: RequestMeta,
  ) {
    const email = dto.email.toLowerCase().trim();
    const pending = await this.prisma.invitation.findFirst({
      where: { organisationId, email, status: "PENDING", revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (pending) {
      throw new ConflictException("An active invitation for this email already exists");
    }

    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      const alreadyMember = await this.prisma.organisationMember.findUnique({
        where: { organisationId_userId: { organisationId, userId: existingUser.id } },
      });
      if (alreadyMember) throw new ConflictException("This user is already a member");
    }

    // Raw token is returned once for out-of-band delivery (email provider pending;
    // documented in TASKS.md as awaiting credentials).
    const raw = randomBytes(32).toString("base64url");
    const invitation = await this.prisma.invitation.create({
      data: {
        organisationId,
        email,
        role: dto.role,
        tokenHash: hashToken(raw),
        invitedById: actorId,
        expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    await this.audit.recordForOrg(
      organisationId,
      {
        actorType: "USER",
        actorUserId: actorId,
        action: "invitations.created",
        resourceType: "invitation",
        resourceId: invitation.id,
        metadata: { email, role: dto.role },
      },
      meta,
    );
    return {
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expiresAt.toISOString(),
      },
      token: raw,
    };
  }

  listInvitations(organisationId: string) {
    return this.prisma.invitation.findMany({
      where: { organisationId, status: "PENDING", revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
  }

  async revokeInvitation(
    organisationId: string,
    actorId: string,
    invitationId: string,
    meta: RequestMeta,
  ) {
    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, organisationId },
    });
    if (!invitation) throw new NotFoundException("Invitation not found");
    await this.prisma.invitation.update({
      where: { id: invitationId },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
    await this.audit.recordForOrg(
      organisationId,
      {
        actorType: "USER",
        actorUserId: actorId,
        action: "invitations.revoked",
        resourceType: "invitation",
        resourceId: invitationId,
      },
      meta,
    );
  }

  async acceptInvitation(userId: string, rawToken: string, meta: RequestMeta) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { organisation: true },
    });
    if (
      !invitation ||
      invitation.status !== "PENDING" ||
      invitation.revokedAt ||
      invitation.expiresAt < new Date()
    ) {
      throw new BadRequestException("This invitation is no longer valid");
    }

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.email !== invitation.email) {
      throw new ForbiddenException("The invitation was issued to a different email address");
    }
    const alreadyMember = await this.prisma.organisationMember.findUnique({
      where: { organisationId_userId: { organisationId: invitation.organisationId, userId } },
    });
    if (alreadyMember) throw new ConflictException("You are already a member of this organisation");

    await this.prisma.$transaction([
      this.prisma.organisationMember.create({
        data: { organisationId: invitation.organisationId, userId, role: invitation.role },
      }),
      this.prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      }),
    ]);
    await this.audit.recordForOrg(
      invitation.organisationId,
      {
        actorType: "USER",
        actorUserId: userId,
        action: "invitations.accepted",
        resourceType: "invitation",
        resourceId: invitation.id,
        metadata: { role: invitation.role },
      },
      meta,
    );
    return {
      organisationId: invitation.organisationId,
      organisationName: invitation.organisation.name,
      role: invitation.role,
    };
  }

  listAuditLogs(organisationId: string, page: number, pageSize: number) {
    return this.audit.listForOrg(organisationId, page, pageSize);
  }

  /** Soft-delete request with a grace period (default 14 days). OWNER only.
   *  Access is blocked by OrganisationGuard while the request is pending; the
   *  purge worker hard-deletes after the grace period (scripts/purge-deleted-orgs.mjs). */
  async requestDeletion(
    organisationId: string,
    actor: { id: string; role: string },
    confirmation: string,
    meta: RequestMeta,
  ) {
    const org = await this.prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
    if (actor.role !== "OWNER") throw new ForbiddenException("Only an OWNER can delete the organisation");
    if (org.deletionRequestedAt) throw new ConflictException("Deletion is already scheduled");
    if (confirmation.trim() !== org.slug) {
      throw new BadRequestException(`Type the organisation slug (${org.slug}) to confirm deletion`);
    }

    const requestedAt = new Date();
    await this.prisma.organisation.update({
      where: { id: organisationId },
      data: { deletionRequestedAt: requestedAt },
    });
    await this.audit.recordForOrg(
      organisationId,
      {
        actorType: "USER",
        actorUserId: actor.id,
        action: "organisation.deletion_requested",
        resourceType: "organisation",
        resourceId: organisationId,
      },
      meta,
    );

    const graceDays = 14;
    return {
      deletionRequestedAt: requestedAt.toISOString(),
      purgeAfter: new Date(requestedAt.getTime() + graceDays * 86_400_000).toISOString(),
      graceDays,
    };
  }

  async cancelDeletion(organisationId: string, actor: { id: string }, meta: RequestMeta) {
    const org = await this.prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
    if (!org.deletionRequestedAt) throw new BadRequestException("No deletion is scheduled");
    await this.prisma.organisation.update({
      where: { id: organisationId },
      data: { deletionRequestedAt: null },
    });
    await this.audit.recordForOrg(
      organisationId,
      {
        actorType: "USER",
        actorUserId: actor.id,
        action: "organisation.deletion_cancelled",
        resourceType: "organisation",
        resourceId: organisationId,
      },
      meta,
    );
    return { cancelled: true };
  }

  private async getMemberOrThrow(organisationId: string, memberId: string) {
    const member = await this.prisma.organisationMember.findFirst({
      where: { id: memberId, organisationId },
    });
    if (!member) throw new NotFoundException("Member not found in this organisation");
    return member;
  }
}


