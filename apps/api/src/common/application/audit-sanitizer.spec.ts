import { describe, expect, it } from "vitest";
import { sanitizeAuditObject } from "./audit-sanitizer.js";

describe("sanitizeAuditObject", () => {
  it("redacts camelCase, snake_case, and nested sensitive keys while preserving safe fields", () => {
    const result = sanitizeAuditObject({
      email: "owner@pilot-electronics.local",
      passwordHash: "hash1",
      passcode_hash: "hash2",
      token_hash: "tokhash",
      refresh_token: "rt",
      accessToken: "at",
      mfa_secret: "secret",
      mfaSecretEnc: "enc",
      csrf_token: "csrf",
      api_key: "key",
      private_key: "priv",
      overridePin: "123456",
      pin: "482910",
      pin_hash: "argon2hash",
      approverPin: "917325",
      deviceToken: "devtok",
      enrollmentToken: "enrolltok",
      shippingAddress: "Yangon",
      nested: {
        authorizationHeader: "Bearer xyz",
        slug: "pilot-electronics",
      },
    });

    expect(result).toEqual({
      email: "owner@pilot-electronics.local",
      passwordHash: "[REDACTED]",
      passcode_hash: "[REDACTED]",
      token_hash: "[REDACTED]",
      refresh_token: "[REDACTED]",
      accessToken: "[REDACTED]",
      mfa_secret: "[REDACTED]",
      mfaSecretEnc: "[REDACTED]",
      csrf_token: "[REDACTED]",
      api_key: "[REDACTED]",
      private_key: "[REDACTED]",
      overridePin: "[REDACTED]",
      pin: "[REDACTED]",
      pin_hash: "[REDACTED]",
      approverPin: "[REDACTED]",
      deviceToken: "[REDACTED]",
      enrollmentToken: "[REDACTED]",
      shippingAddress: "Yangon",
      nested: {
        authorizationHeader: "[REDACTED]",
        slug: "pilot-electronics",
      },
    });
  });
});
