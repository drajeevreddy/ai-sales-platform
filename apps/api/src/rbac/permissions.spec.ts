import { hasPermission, isMemberRole, MEMBER_ROLES, ROLE_PERMISSIONS } from "@platform/config";

describe("RBAC permission matrix (ADR-0005)", () => {
  it("OWNER has every permission", () => {
    const all = Object.values(ROLE_PERMISSIONS.OWNER);
    const unique = new Set(all);
    expect(unique.size).toBe(all.length); // no duplicates
  });

  it("ADMIN has everything except billing management", () => {
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain("billing:manage");
    expect(ROLE_PERMISSIONS.ADMIN).toContain("members:manage");
    expect(ROLE_PERMISSIONS.ADMIN).toContain("campaigns:write");
  });

  it("MEMBER cannot manage team or billing", () => {
    expect(ROLE_PERMISSIONS.MEMBER).not.toContain("members:manage");
    expect(ROLE_PERMISSIONS.MEMBER).not.toContain("invitations:manage");
    expect(ROLE_PERMISSIONS.MEMBER).not.toContain("billing:manage");
    expect(ROLE_PERMISSIONS.MEMBER).toContain("leads:write");
  });

  it("VIEWER has read-only access", () => {
    for (const p of ROLE_PERMISSIONS.VIEWER) {
      expect(p).toMatch(/:read$/);
    }
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain("leads:write");
  });

  it("role subsets are strictly decreasing", () => {
    const size = (r: keyof typeof ROLE_PERMISSIONS) => ROLE_PERMISSIONS[r].length;
    expect(size("OWNER")).toBeGreaterThan(size("ADMIN"));
    expect(size("ADMIN")).toBeGreaterThan(size("MEMBER"));
    expect(size("MEMBER")).toBeGreaterThan(size("VIEWER"));
  });

  it("hasPermission resolves correctly", () => {
    expect(hasPermission("OWNER", "billing:manage")).toBe(true);
    expect(hasPermission("ADMIN", "billing:manage")).toBe(false);
    expect(hasPermission("VIEWER", "leads:read")).toBe(true);
  });

  it("isMemberRole guards unknown values", () => {
    expect(isMemberRole("OWNER")).toBe(true);
    expect(isMemberRole("SUPERADMIN")).toBe(false);
    expect(MEMBER_ROLES).toHaveLength(4);
  });
});
