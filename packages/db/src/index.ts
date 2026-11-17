import { PrismaClient, Prisma } from "@prisma/client";

// Re-export Prisma enums used across the platform so packages can import them
// from @platform/db without a direct @prisma/client dependency.
export { UsageMetric, AgentType, LeadStatus } from "@prisma/client";

export { Prisma, PrismaClient };
export type { Prisma as PrismaTypes } from "@prisma/client";

/** Platform-level client (role app_owner). Use ONLY for platform operations:
 *  authentication, membership, invitations, organisation lifecycle.
 *  Must never be used for tenant business data reads/writes. */
export type PlatformDb = PrismaClient;

/** Transaction-scoped handle inside withTenant(); RLS-bound (role app_user). */
export type TenantTx = Prisma.TransactionClient;

/**
 * Runs `fn` inside a transaction with the organisation-scoped GUC set,
 * so every query on RLS-enabled tenant tables is filtered by organisation.
 */
export async function withTenant<T>(
  db: PrismaClient,
  organisationId: string,
  fn: (tx: TenantTx) => Promise<T>,
): Promise<T> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${organisationId}, true)`;
      return fn(tx);
    },
    // Steps that wrap several round-trips (imports, syncs) need headroom;
    // long-running LLM work must never run inside these transactions.
    { maxWait: 5_000, timeout: 20_000 },
  );
}
