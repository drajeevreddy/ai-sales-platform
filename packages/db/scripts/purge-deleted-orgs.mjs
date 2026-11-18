#!/usr/bin/env node
/**
 * Hard-deletes organisations whose deletion grace period has elapsed.
 *
 * Usage:
 *   node scripts/purge-deleted-orgs.mjs            # deletes due organisations
 *   node scripts/purge-deleted-orgs.mjs --dry-run  # lists what would be deleted
 *
 * Schedule it daily (systemd timer or cron). The grace period defaults to 14
 * days and can be overridden with DELETION_GRACE_DAYS.
 *
 * Uses DATABASE_URL (app_owner). Cascading FKs remove every tenant-owned row,
 * including audit logs for that organisation.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const dryRun = process.argv.includes("--dry-run");
const graceDays = Number(process.env.DELETION_GRACE_DAYS ?? 14);

if (!Number.isFinite(graceDays) || graceDays < 0) {
  console.error("DELETION_GRACE_DAYS must be a non-negative number");
  process.exit(1);
}

const cutoff = new Date(Date.now() - graceDays * 86_400_000);
const due = await prisma.organisation.findMany({
  where: { deletionRequestedAt: { not: null, lte: cutoff } },
  select: { id: true, name: true, slug: true, deletionRequestedAt: true },
  orderBy: { deletionRequestedAt: "asc" },
});

if (due.length === 0) {
  console.log(`No organisations are due for purge (grace period: ${graceDays} days).`);
  await prisma.$disconnect();
  process.exit(0);
}

for (const org of due) {
  if (dryRun) {
    console.log(`[dry-run] would delete ${org.slug} (${org.id}), requested ${org.deletionRequestedAt?.toISOString()}`);
    continue;
  }
  await prisma.organisation.delete({ where: { id: org.id } });
  console.log(`deleted ${org.slug} (${org.id})`);
}

console.log(
  dryRun
    ? `Dry run complete: ${due.length} organisation(s) due.`
    : `Purge complete: ${due.length} organisation(s) deleted.`,
);
await prisma.$disconnect();
