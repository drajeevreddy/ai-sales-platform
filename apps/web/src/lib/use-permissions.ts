"use client";

import { hasPermission, type Permission } from "./permissions";
import { useSession } from "./session";
import { useOrgStore } from "./stores";

/**
 * Role-based gating that mirrors the server's RBAC. The selected membership's
 * role drives what the UI exposes; the API always re-checks server-side.
 */
export function usePermissions(): {
  role: string;
  can: (permission: Permission) => boolean;
} {
  const session = useSession();
  const orgId = useOrgStore((state) => state.organisationId);
  const membership = session.data?.memberships.find(
    (m) => m.organisationId === orgId,
  );
  const role = membership?.role ?? "VIEWER";
  const overrides = membership?.permissionOverrides;
  return {
    role,
    can: (permission) =>
      overrides ? overrides.includes(permission) : hasPermission(role, permission),
  };
}
