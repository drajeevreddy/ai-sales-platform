import { CanActivate, type ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { isMemberRole } from "@platform/config";
import { PrismaService } from "../prisma/prisma.service";
import { IS_PUBLIC_KEY, ORG_SCOPED_KEY, ORGANISATION_HEADER } from "../common/constants";
import { MembershipContext } from "../common/request-context";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Verifies organisation membership server-side. The client-supplied
 *  X-Organisation-Id header is never trusted as authorisation on its own:
 *  membership is re-validated against the database on every request. */
@Injectable()
export class OrganisationGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isOrgScoped = this.reflector.getAllAndOverride<boolean>(ORG_SCOPED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic || !isOrgScoped) return true;

    const req = context.switchToHttp().getRequest();
    const requested = req.headers[ORGANISATION_HEADER];
    const organisationId = Array.isArray(requested) ? requested[0] : requested;

    if (typeof organisationId !== "string" || !UUID_RE.test(organisationId)) {
      throw new ForbiddenException(`Missing or invalid ${ORGANISATION_HEADER} header`);
    }

    const membership = await this.prisma.organisationMember.findUnique({
      where: { organisationId_userId: { organisationId, userId: req.user.id } },
      include: {
        organisation: true,
        customRole: { include: { permissions: { include: { permission: true } } } },
      },
    });
    if (!membership || membership.organisation.deletedAt) {
      throw new ForbiddenException("Not a member of this organisation");
    }
    if (membership.organisation.deletionRequestedAt) {
      // While deletion is scheduled only read-only recovery endpoints remain
      // usable: view the summary, export data, or cancel the deletion.
      const path = req.originalUrl.split("?")[0] as string;
      const allowed =
        path.endsWith("/organisations/current") ||
        path.endsWith("/organisations/current/export") ||
        path.endsWith("/organisations/current/deletion-request");
      if (!allowed) {
        throw new ForbiddenException(
          "This organisation is pending deletion. Cancel the deletion to restore access.",
        );
      }
    }
    if (!isMemberRole(membership.role)) {
      throw new ForbiddenException("Unknown role assignment");
    }

    req.membership = {
      organisationId: membership.organisationId,
      organisationName: membership.organisation.name,
      organisationSlug: membership.organisation.slug,
      plan: membership.organisation.plan,
      role: membership.role,
      ...(membership.customRole
        ? {
            permissionOverrides: membership.customRole.permissions.map(
              (rp) => rp.permission.name,
            ),
          }
        : {}),
    } satisfies MembershipContext;
    return true;
  }
}
