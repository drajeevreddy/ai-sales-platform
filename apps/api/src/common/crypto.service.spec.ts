import { deriveEncryptionKey, decryptSecret, encryptSecret } from "@platform/config";

describe("secret encryption envelope", () => {
  const key = deriveEncryptionKey("a-test-encryption-key-with-32-chars", true);

  it("round-trips a secret", () => {
    expect(decryptSecret(encryptSecret("super-secret", key), key)).toBe("super-secret");
  });

  it("uses a fresh IV so two encryptions differ", () => {
    expect(encryptSecret("same", key)).not.toBe(encryptSecret("same", key));
  });

  it("rejects a wrong key or corrupted payload", () => {
    const stored = encryptSecret("secret", key);
    const other = deriveEncryptionKey("another-encryption-key-with-32-chars", true);
    expect(() => decryptSecret(stored, other)).toThrow();
    expect(() => decryptSecret("invalid", key)).toThrow("invalid encrypted value");
  });
});
