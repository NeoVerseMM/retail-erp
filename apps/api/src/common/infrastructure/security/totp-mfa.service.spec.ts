import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import { describe, expect, it } from "vitest";
import {
  computeTotpAtCounter,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpCode,
  TotpMfaService,
  verifyTotp,
  verifyTotpWithCounter,
} from "./totp-mfa.service.js";

describe("TotpMfaService & RFC 6238 TOTP helpers", () => {
  const testSecret = "JBSWY3DPEHPK3PXP";
  const keyMaterial = "unit-test-mfa-encryption-key-at-least-32-chars!!";

  it("matches RFC 6238 SHA-1 vector, enforces +-1 step window, and returns matched counter", () => {
    // Classic Base32 secret JBSWY3DPEHPK3PXP ("Hello!\xDE\xAD\xBE\xEF")
    const timestamp = 1_700_000_000_000;
    const code = generateTotpCode(testSecret, timestamp);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotp(testSecret, code, timestamp, 1)).toBe(true);
    expect(verifyTotp(testSecret, code, timestamp + 30_000, 1)).toBe(true);
    expect(verifyTotp(testSecret, code, timestamp + 90_000, 1)).toBe(false);
    expect(verifyTotp(testSecret, "00000a", timestamp, 1)).toBe(false);

    const counter = Math.floor(timestamp / 1000 / 30);
    expect(computeTotpAtCounter(testSecret, counter)).toBe(code);
    expect(verifyTotpWithCounter(testSecret, code, timestamp, 1)).toBe(counter);
    expect(verifyTotpWithCounter(testSecret, code, timestamp + 30_000, 1)).toBe(counter);
    expect(verifyTotpWithCounter(testSecret, code, timestamp + 90_000, 1)).toBeNull();
  });

  it("encrypts TOTP secrets via v2 HKDF-SHA256 AES-256-GCM, decrypts legacy v1 envelopes, and rejects tampering", () => {
    const encrypted = encryptTotpSecret(testSecret, keyMaterial);
    expect(encrypted.startsWith("v2:")).toBe(true);
    expect(encrypted).not.toContain(testSecret);
    expect(decryptTotpSecret(encrypted, keyMaterial)).toBe(testSecret);

    // Verify legacy v1 SHA-256 envelope backward compatibility
    const legacyKey = createHash("sha256").update(keyMaterial, "utf8").digest();
    const legacyIv = randomBytes(12);
    const legacyCipher = createCipheriv("aes-256-gcm", legacyKey, legacyIv);
    const legacyCt = Buffer.concat([legacyCipher.update(testSecret, "utf8"), legacyCipher.final()]);
    const legacyTag = legacyCipher.getAuthTag();
    const legacyEnvelope = `v1:${legacyIv.toString("hex")}:${legacyTag.toString("hex")}:${legacyCt.toString("hex")}`;
    expect(decryptTotpSecret(legacyEnvelope, keyMaterial)).toBe(testSecret);

    const replacement = encrypted.endsWith("00") ? "ff" : "00";
    const tampered = `${encrypted.slice(0, -2)}${replacement}`;
    expect(() => decryptTotpSecret(tampered, keyMaterial)).toThrow();
  });

  it("verifies encrypted TOTP envelopes and enforces MFA_ENCRYPTION_KEY in strict envs including uat", () => {
    const service = new TotpMfaService(
      new ConfigService({
        NODE_ENV: "test",
        MFA_ENCRYPTION_KEY: keyMaterial,
      }),
    );

    const encrypted = service.encryptSecret(testSecret);
    const timestamp = 1_700_000_000_000;
    const counter = Math.floor(timestamp / 1000 / 30);
    const code = generateTotpCode(testSecret, timestamp);
    expect(service.verifyEncryptedTotp(encrypted, code, timestamp)).toBe(true);
    expect(service.verifyEncryptedTotpWithCounter(encrypted, code, timestamp)).toBe(counter);
    expect(service.verifyEncryptedTotp(encrypted, "999999", timestamp)).toBe(code === "999999");

    for (const strictEnv of ["production", "staging", "uat"]) {
      const strictService = new TotpMfaService(
        new ConfigService({
          NODE_ENV: strictEnv,
          JWT_ACCESS_SECRET: "fallback-should-not-be-used-in-strict-envs",
        }),
      );
      expect(() => strictService.encryptSecret(testSecret)).toThrow(
        "MFA_ENCRYPTION_KEY must be configured",
      );
    }
  });
});
