import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../domain/domain-error.js";
import { PasswordHasherService } from "./password-hasher.service.js";

describe("PasswordHasherService", () => {
  const hasher = new PasswordHasherService();

  it("hashes and verifies secrets using Argon2id", async () => {
    const hashed = await hasher.hashSecret("DevAdmin#2026!");
    expect(hashed.startsWith("$argon2id$")).toBe(true);
    await expect(hasher.verifySecret(hashed, "DevAdmin#2026!")).resolves.toBe(true);
    await expect(hasher.verifySecret(hashed, "wrong-secret")).resolves.toBe(false);
  });

  it("accepts strong 6-12 digit customer passcodes and rejects weak ones", () => {
    expect(() => hasher.validatePasscodeFormat("246810")).not.toThrow();
    expect(() => hasher.validatePasscodeFormat("83920419")).not.toThrow();

    expect(() => hasher.validatePasscodeFormat("12345")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePasscodeFormat("12a456")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePasscodeFormat("111111")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePasscodeFormat("123456")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePasscodeFormat("654321")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePasscodeFormat("890123")).toThrow(ValidationDomainError);
  });

  it("accepts strong 6-8 digit staff POS PINs and rejects 4-digit, weak, or malformed ones", () => {
    expect(() => hasher.validatePosPinFormat("482910")).not.toThrow();
    expect(() => hasher.validatePosPinFormat("90481725")).not.toThrow();

    expect(() => hasher.validatePosPinFormat("4829")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("12345")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("123456789")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("12a456")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("000000")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("777777")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("123456")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("654321")).toThrow(ValidationDomainError);
    expect(() => hasher.validatePosPinFormat("890123")).toThrow(ValidationDomainError);
  });

  it("enforces staff password strength while keeping Admin1234! valid", () => {
    expect(() => hasher.validateStaffPasswordStrength("Admin1234!")).not.toThrow();
    expect(() => hasher.validateStaffPasswordStrength("DevAdmin#2026!")).not.toThrow();
    expect(() => hasher.validateStaffPasswordStrength("LongPassphrase99")).not.toThrow();

    expect(() => hasher.validateStaffPasswordStrength("Short123!")).toThrow(ValidationDomainError);
    expect(() => hasher.validateStaffPasswordStrength(`${"A".repeat(120)}1234567890`)).toThrow(
      ValidationDomainError,
    );
    expect(() => hasher.validateStaffPasswordStrength("abcdefghij")).toThrow(ValidationDomainError);
    expect(() => hasher.validateStaffPasswordStrength("Pass111111!")).toThrow(
      ValidationDomainError,
    );
    expect(() => hasher.validateStaffPasswordStrength("Password12345")).toThrow(
      ValidationDomainError,
    );
    expect(() => hasher.validateStaffPasswordStrength("Abcdef9999!")).toThrow(
      ValidationDomainError,
    );
    expect(() => hasher.validateStaffPasswordStrength("Qwerty9999!")).toThrow(
      ValidationDomainError,
    );
    expect(() => hasher.validateStaffPasswordStrength("password1234")).toThrow(
      ValidationDomainError,
    );
  });

  it("generates opaque tokens and deterministic SHA-256 digests", () => {
    const token = hasher.generateOpaqueToken(32);
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(hasher.sha256Hex("abc")).toBe(hasher.sha256Hex("abc"));
    expect(hasher.sha256Hex("abc")).not.toBe(hasher.sha256Hex("abd"));
  });
});
