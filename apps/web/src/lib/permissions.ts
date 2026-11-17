/**
 * Client-side mirror of packages/config/src/permissions.ts so the UI can gate
 * actions the same way the server does. The server always re-checks.
 */

export type Permission =
  | "org:read"
  | "org:manage"
  | "members:read"
  | "members:manage"
  | "invitations:manage"
  | "settings:read"
  | "settings:manage"
  | "leads:read"
  | "leads:write"
  | "campaigns:read"
  | "campaigns:write"
  | "campaigns:send"
  | "conversations:read"
  | "conversations:write"
  | "calls:read"
  | "calls:write"
  | "crm:read"
  | "crm:manage"
  | "approvals:read"
  | "approvals:decide"
  | "integrations:read"
  | "integrations:manage"
  | "audit:read"
  | "billing:manage";

export const MEMBER_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const;

export type MemberRoleName = (typeof MEMBER_ROLES)[number];

export const ROLE_PERMISSIONS: Record<MemberRoleName, readonly Permission[]> = {
  OWNER: [
    "org:read", "org:manage", "members:read", "members:manage",
    "invitations:manage", "settings:read", "settings:manage", "leads:read",
    "leads:write", "campaigns:read", "campaigns:write", "campaigns:send",
    "conversations:read", "conversations:write", "calls:read", "calls:write",
    "crm:read", "crm:manage", "approvals:read", "approvals:decide",
    "integrations:read", "integrations:manage", "audit:read", "billing:manage",
  ],
  ADMIN: [
    "org:read", "org:manage", "members:read", "members:manage",
    "invitations:manage", "settings:read", "settings:manage", "leads:read",
    "leads:write", "campaigns:read", "campaigns:write", "campaigns:send",
    "conversations:read", "conversations:write", "calls:read", "calls:write",
    "crm:read", "crm:manage", "approvals:read", "approvals:decide",
    "integrations:read", "integrations:manage", "audit:read",
  ],
  MEMBER: [
    "org:read", "members:read", "settings:read", "leads:read", "leads:write",
    "campaigns:read", "campaigns:write", "conversations:read",
    "conversations:write", "calls:read", "crm:read", "approvals:read",
    "integrations:read",
  ],
  VIEWER: [
    "org:read", "members:read", "settings:read", "leads:read",
    "campaigns:read", "conversations:read", "calls:read", "crm:read",
    "approvals:read", "integrations:read",
  ],
};

export function isMemberRole(value: string): value is MemberRoleName {
  return (MEMBER_ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: string, permission: Permission): boolean {
  if (!isMemberRole(role)) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}
