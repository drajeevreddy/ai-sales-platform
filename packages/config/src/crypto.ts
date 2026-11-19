import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

/**
 * Shared AES-256-GCM envelope used for integration credentials and TOTP
 * secrets. Kept in @platform/config so both the API and the key-rotation
 * script use exactly the same format (v1:iv:tag:ciphertext, all base64).
 */

const DEV_KEY_SECRET = "dev-only-encryption-key-0123456789";
const SCRYPT_SALT = "platform-credential-vault";

export function deriveEncryptionKey(secret: string | undefined, isDev: boolean): Buffer {
  if (secret && secret.length >= 32) return scryptSync(secret, SCRYPT_SALT, 32);
  if (isDev) return scryptSync(DEV_KEY_SECRET, SCRYPT_SALT, 32);
  throw new Error("CREDENTIAL_ENCRYPTION_KEY must be set (32+ chars) in production");
}

export function encryptSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
}

export function decryptSecret(stored: string, key: Buffer): string {
  const [version, iv, tag, data] = stored.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("invalid encrypted value");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}
