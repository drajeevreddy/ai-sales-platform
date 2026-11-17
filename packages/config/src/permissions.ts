/**
 * RBAC vocabulary and permission matrix.
 * Single source of truth for role→permission mapping (ADR-0005).
 * Must stay in sync with the MemberRole enum in @platform/db's Prisma schema.
 */

export type MemberRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export const MEMBER_ROLES: readonly MemberRole[] = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];

export type Permission =
  // Organisation & team
  | "org:read"
  | "org:manage"
  | "members:read"
  | "members:manage"
  | "invitations:manage"
  // Business configuration
  | "settings:read"
  | "settings:manage"
  // Leads
  | "leads:read"
  | "leads:write"
  // Campaigns & outreach
  | "campaigns:read"
  | "campaigns:write"
  | "campaigns:send"
  // Conversations
  | "conversations:read"
  | "conversations:write"
  // Voice
  | "calls:read"
  | "calls:write"
  // CRM
  | "crm:read"
  | "crm:manage"
  // Approvals
  | "approvals:read"
  | "approvals:decide"
  // Integrations
  | "integrations:read"
  | "integrations:manage"
  // Governance
  | "audit:read"
  | "billing:manage";

const ALL_PERMISSIONS: Permission[] = [
  "org:read", "org:manage", "members:read", "members:manage", "invitations:manage",
  "settings:read", "settings:manage",
  "leads:read", "leads:write",
  "campaigns:read", "campaigns:write", "campaigns:send",
  "conversations:read", "conversations:write",
  "calls:read", "calls:write",
  "crm:read", "crm:manage",
  "approvals:read", "approvals:decide",
  "integrations:read", "integrations:manage",
  "audit:read",
  "billing:manage",
];

export const ROLE_PERMISSIONS: Record<MemberRole, readonly Permission[]> = {
  OWNER: ALL_PERMISSIONS,
  ADMIN: ALL_PERMISSIONS.filter((p) => p !== "billing:manage"),
  MEMBER: [
    "org:read", "members:read",
    "settings:read",
    "leads:read", "leads:write",
    "campaigns:read", "campaigns:write",
    "conversations:read", "conversations:write",
    "calls:read",
    "crm:read",
    "approvals:read",
    "integrations:read",
  ],
  VIEWER: [
    "org:read", "members:read",
    "settings:read",
    "leads:read",
    "campaigns:read",
    "conversations:read",
    "calls:read",
    "crm:read",
    "approvals:read",
    "integrations:read",
  ],
};

export function hasPermission(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function isMemberRole(value: string): value is MemberRole {
  return (MEMBER_ROLES as readonly string[]).includes(value);
}
