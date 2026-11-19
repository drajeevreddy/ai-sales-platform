#!/usr/bin/env node
/**
 * Re-encrypt stored secrets under a new CREDENTIAL_ENCRYPTION_KEY.
 *
 * Usage:
 *   OLD_CREDENTIAL_ENCRYPTION_KEY=... NEW_CREDENTIAL_ENCRYPTION_KEY=... \
 *     pnpm --filter @platform/db db:rotate-key -- --dry-run   # counts only
 *   OLD_CREDENTIAL_ENCRYPTION_KEY=... NEW_CREDENTIAL_ENCRYPTION_KEY=... \
 *     pnpm --filter @platform/db db:rotate-key
 *
 * Covers integration credential payloads and TOTP secrets (both use the shared
 * AES-256-GCM v1 envelope). Safe to re-run: values already readable with the
 * new key are skipped. Keep both keys available until every row is rotated.
 * No plaintext secret is ever logged.
 */
import { PrismaClient } from "@prisma/client";
import config from "../../config/dist/index.js";

const { deriveEncryptionKey, decryptSecret, encryptSecret } = config;

const oldSecret = process.env.OLD_CREDENTIAL_ENCRYPTION_KEY;
const newSecret = process.env.NEW_CREDENTIAL_ENCRYPTION_KEY;
if (!oldSecret || !newSecret || oldSecret.length < 32 || newSecret.length < 32) {
  console.error("OLD_CREDENTIAL_ENCRYPTION_KEY and NEW_CREDENTIAL_ENCRYPTION_KEY must both be 32+ chars");
  process.exit(1);
}

const isDev = ["development", "test"].includes(process.env.NODE_ENV ?? "development");
const oldKey = deriveEncryptionKey(oldSecret, isDev);
const newKey = deriveEncryptionKey(newSecret, isDev);
const dryRun = process.argv.includes("--dry-run");

const prisma = new PrismaClient();

/** Returns the re-encrypted value, or null when it was already rotated. */
function rotate(value) {
  try {
    return encryptSecret(decryptSecret(value, oldKey), newKey);
  } catch (error) {
    try {
      decryptSecret(value, newKey);
      return null; // already rotated by an earlier run
    } catch {
      throw error; // unreadable with either key: do not touch it
    }
  }
}

async function rotateRows(label, rows, field, update) {
  let changed = 0;
  let skipped = 0;
  const unreadable = [];
  for (const row of rows) {
    let next;
    try {
      next = rotate(row[field]);
    } catch {
      // Do not abort halfway through: report the row ids so an operator can
      // supply the correct OLD key and re-run (the operation is idempotent).
      unreadable.push(row.id);
      continue;
    }
    if (next === null) {
      skipped += 1;
      continue;
    }
    if (!dryRun) await update(row.id, next);
    changed += 1;
  }
  console.log(`${label}: ${changed} to re-encrypt, ${skipped} already rotated, ${unreadable.length} unreadable`);
  if (unreadable.length > 0) {
    console.error(`Unreadable row ids (wrong OLD key or corrupt data): ${unreadable.join(", ")}`);
    process.exitCode = 1;
  }
  return changed;
}

try {
  const credentials = await prisma.integrationCredential.findMany({
    where: { encryptedSecrets: { not: null } },
    select: { id: true, encryptedSecrets: true },
  });
  const users = await prisma.user.findMany({
    where: { mfaSecret: { not: null } },
    select: { id: true, mfaSecret: true },
  });

  console.log(
    dryRun
      ? `Dry run: ${credentials.length} credential row(s), ${users.length} TOTP secret(s) to inspect.`
      : `Rotating ${credentials.length} credential row(s) and ${users.length} TOTP secret(s)...`,
  );

  await rotateRows("integration_credentials", credentials.map((c) => ({ id: c.id, value: c.encryptedSecrets })), "value",
    (id, value) => prisma.integrationCredential.update({ where: { id }, data: { encryptedSecrets: value } }));
  await rotateRows("users.mfaSecret", users.map((u) => ({ id: u.id, value: u.mfaSecret })), "value",
    (id, value) => prisma.user.update({ where: { id }, data: { mfaSecret: value } }));

  console.log(dryRun ? "Dry run complete; nothing was written." : "Rotation complete.");
} finally {
  await prisma.$disconnect();
}
