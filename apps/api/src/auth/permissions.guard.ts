import { CanActivate, type ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { hasPermission, type Permission } from "@platform/config";
import { PERMISSIONS_KEY } from "../common/constants";

/** Server-side RBAC enforcement (ADR-0005). Never rely on UI gating. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const { membership } = context.switchToHttp().getRequest();
    if (!membership) throw new ForbiddenException("Organisation context required");
    for (const permission of required) {
      const allowed = membership.permissionOverrides
        ? membership.permissionOverrides.includes(permission)
        : hasPermission(membership.role, permission);
      if (!allowed) {
        throw new ForbiddenException(`Missing permission: ${permission}`);
      }
    }
    return true;
  }
}
