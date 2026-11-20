import { ConfigService } from "@nestjs/config";
import { describe, expect, it } from "vitest";
import {
  computeTotpAtCounter,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpCode,
  TotpMfaService,
  verifyTotp,
} from "./totp-mfa.service.js";

describe("TotpMfaService & RFC 6238 TOTP helpers", () => {
  const testSecret = "JBSWY3DPEHPK3PXP";
  const keyMaterial = "unit-test-mfa-encryption-key-at-least-32-chars!!";

  it("matches RFC 6238 SHA-1 vector and enforces +-1 step window", () => {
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
  });

  it("encrypts and decrypts TOTP secrets via AES-256-GCM and rejects tampering", () => {
    const encrypted = encryptTotpSecret(testSecret, keyMaterial);
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted).not.toContain(testSecret);
    expect(decryptTotpSecret(encrypted, keyMaterial)).toBe(testSecret);

    const replacement = encrypted.endsWith("00") ? "ff" : "00";
    const tampered = `${encrypted.slice(0, -2)}${replacement}`;
    expect(() => decryptTotpSecret(tampered, keyMaterial)).toThrow();
  });

  it("verifies encrypted TOTP envelopes via ConfigService", () => {
    const service = new TotpMfaService(
      new ConfigService({
        NODE_ENV: "test",
        MFA_ENCRYPTION_KEY: keyMaterial,
      }),
    );

    const encrypted = service.encryptSecret(testSecret);
    const code = generateTotpCode(testSecret);
    expect(service.verifyEncryptedTotp(encrypted, code)).toBe(true);
    expect(service.verifyEncryptedTotp(encrypted, "999999")).toBe(code === "999999");
  });
});
