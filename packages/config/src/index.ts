import { hasPermission, isMemberRole, MEMBER_ROLES, ROLE_PERMISSIONS, PLAN_LIMITS } from "./permissions";
export { hasPermission, isMemberRole, MEMBER_ROLES, ROLE_PERMISSIONS, PLAN_LIMITS };
export type { MemberRole, Permission, PlanLimits, UsageMetricName } from "./permissions";

/** PLAN_LIMITS placeholder lands with Phase 8 billing; entitlements will be
 *  configuration-driven (ARCHITECTURE.md §13), never scattered plan checks. */
