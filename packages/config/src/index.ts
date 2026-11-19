import { hasPermission, isMemberRole, MEMBER_ROLES, ROLE_PERMISSIONS, PLAN_LIMITS, ALL_PERMISSIONS } from "./permissions";
export { hasPermission, isMemberRole, MEMBER_ROLES, ROLE_PERMISSIONS, PLAN_LIMITS, ALL_PERMISSIONS };
export type { MemberRole, Permission, PlanLimits, UsageMetricName } from "./permissions";
export { deriveEncryptionKey, encryptSecret, decryptSecret } from "./crypto";

/** PLAN_LIMITS placeholder lands with Phase 8 billing; entitlements will be
 *  configuration-driven (ARCHITECTURE.md §13), never scattered plan checks. */
