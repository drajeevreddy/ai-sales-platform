/** Standard success envelope for the REST API. */
export interface ApiResponse<T> {
  data: T;
}

/** Standard error envelope (matches the HTTP exception filter). */
export interface ApiError {
  statusCode: number;
  message: string;
  code?: string;
  details?: unknown;
  /** Correlation id echoed from the x-request-id header (support/debugging). */
  requestId?: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface PaginationQuery {
  page?: number;
  pageSize?: number;
}

export interface AuthUserDto {
  id: string;
  email: string;
  name: string;
  status: string;
  /** True when TOTP two-factor authentication is enabled for this account. */
  mfaEnabled: boolean;
}

export interface MembershipDto {
  organisationId: string;
  organisationName: string;
  organisationSlug: string;
  plan: string;
  role: string;
  /** Permission names granted by an assigned custom role. */
  permissionOverrides?: string[];
}

export interface SessionUserDto extends AuthUserDto {
  memberships: MembershipDto[];
}

export interface AuditLogDto {
  id: string;
  organisationId: string | null;
  actorType: string;
  actorUserId: string | null;
  actorLabel: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: string;
}
