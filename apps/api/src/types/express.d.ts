/**
 * Express request augmentation used by the platform guards and telemetry.
 * Populated by JwtAuthGuard / OrganisationGuard / TelemetryMiddleware.
 */
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      sessionId?: string;
      user?: { id: string; email: string; name: string };
      membership?: {
        organisationId: string;
        organisationName: string;
        organisationSlug: string;
        plan: string;
        role: string;
        permissionOverrides?: string[];
      };
    }
  }
}

export {};
