import { hasPermission, isMemberRole, MEMBER_ROLES, ROLE_PERMISSIONS } from "./permissions";
export { hasPermission, isMemberRole, MEMBER_ROLES, ROLE_PERMISSIONS };
export type { MemberRole, Permission } from "./permissions";

/** PLAN_LIMITS placeholder lands with Phase 8 billing; entitlements will be
 *  configuration-driven (ARCHITECTURE.md §13), never scattered plan checks. */
