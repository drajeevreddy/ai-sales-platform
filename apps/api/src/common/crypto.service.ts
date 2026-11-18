import { Injectable } from "@nestjs/common";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

/**
 * General-purpose server-side secret encryption (AES-256-GCM).
 * Same key source as the integration credential vault; used for TOTP secrets.
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor() {
    const secret = process.env["CREDENTIAL_ENCRYPTION_KEY"];
    if (!secret || secret.length < 32) {
      if (process.env["NODE_ENV"] === "test" || process.env["NODE_ENV"] === "development") {
        this.key = scryptSync("dev-only-encryption-key-0123456789", "salt", 32);
      } else {
        throw new Error("CREDENTIAL_ENCRYPTION_KEY must be set (32+ chars) in production");
      }
    } else {
      this.key = scryptSync(secret, "platform-credential-vault", 32);
    }
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
  }

  decrypt(stored: string): string {
    const [version, iv, tag, data] = stored.split(":");
    if (version !== "v1" || !iv || !tag || !data) throw new Error("invalid encrypted value");
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  }
}
