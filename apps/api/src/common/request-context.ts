import type { MemberRole } from "@platform/config";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  status: string;
}

export interface MembershipContext {
  organisationId: string;
  organisationName: string;
  organisationSlug: string;
  plan: string;
  role: MemberRole;
  /** Permission names from a custom role, when one is assigned. */
  permissionOverrides?: string[];
}

/** Request with authentication context attached by the guards. */
export interface AuthedRequest {
  user?: AuthenticatedUser;
  membership?: MembershipContext;
  sessionId?: string;
  cookies?: Record<string, string | undefined>;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
}

export const ORGANISATION_HEADER = "x-organisation-id";
export const COOKIE_ACCESS = "at";
export const COOKIE_REFRESH = "rt";
