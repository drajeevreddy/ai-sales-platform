import { SetMetadata, createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Permission } from "@platform/config";
import type { AuthenticatedUser, MembershipContext } from "./request-context";
import { IS_PUBLIC_KEY, PERMISSIONS_KEY, ORG_SCOPED_KEY } from "./constants";

export { IS_PUBLIC_KEY, PERMISSIONS_KEY, ORG_SCOPED_KEY, ORGANISATION_HEADER } from "./constants";

/** Marks an endpoint as unauthenticated. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Requires an X-Organisation-Id header with verified membership. */
export const OrganisationScoped = () => SetMetadata(ORG_SCOPED_KEY, true);

/** Requires all listed permissions for the caller's role in the current organisation. */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined =>
    ctx.switchToHttp().getRequest().user,
);

export const CurrentMembership = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): MembershipContext | undefined =>
    ctx.switchToHttp().getRequest().membership,
);

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export function extractRequestMeta(req: {
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
}): RequestMeta {
  const ua = req.headers["user-agent"];
  return {
    ipAddress: req.ip,
    userAgent: Array.isArray(ua) ? ua[0] : ua,
  };
}
