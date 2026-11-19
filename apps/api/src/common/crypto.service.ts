import { Injectable } from "@nestjs/common";
import { deriveEncryptionKey, decryptSecret, encryptSecret } from "@platform/config";

/**
 * Server-side secret encryption (AES-256-GCM). Uses the shared envelope from
 * @platform/config so the key-rotation script can re-encrypt stored values
 * with byte-for-byte identical framing.
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor() {
    this.key = deriveEncryptionKey(
      process.env["CREDENTIAL_ENCRYPTION_KEY"],
      ["test", "development"].includes(process.env["NODE_ENV"] ?? "development"),
    );
  }

  encrypt(plain: string): string {
    return encryptSecret(plain, this.key);
  }

  decrypt(stored: string): string {
    return decryptSecret(stored, this.key);
  }
}
