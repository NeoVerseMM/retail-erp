import { describe, expect, it, vi } from "vitest";
import { generateSafeUuid, isValidUuid } from "./uuid.js";

describe("generateSafeUuid", () => {
  it("generates a valid RFC-4122 UUID v4 in default environment", () => {
    const uuid = generateSafeUuid();
    expect(isValidUuid(uuid)).toBe(true);
    expect(uuid.charAt(14)).toBe("4");
    expect(["8", "9", "a", "b"]).toContain(uuid.charAt(19).toLowerCase());
  });

  it("generates unique UUIDs on subsequent calls", () => {
    const set = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const id = generateSafeUuid();
      expect(set.has(id)).toBe(false);
      set.add(id);
    }
  });

  it("falls back to getRandomValues when crypto.randomUUID is undefined (e.g. non-secure mobile HTTP)", () => {
    const originalCrypto = globalThis.crypto;
    try {
      // Emulate mobile browser in non-secure HTTP context
      const mockCrypto = {
        getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
          return originalCrypto.getRandomValues(array);
        },
        randomUUID: undefined,
      } as unknown as Crypto;

      vi.stubGlobal("crypto", mockCrypto);

      const id = generateSafeUuid();
      expect(isValidUuid(id)).toBe(true);
      expect(id.charAt(14)).toBe("4");
      expect(["8", "9", "a", "b"]).toContain(id.charAt(19).toLowerCase());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back to Math.random when no crypto object exists", () => {
    vi.stubGlobal("crypto", undefined);
    try {
      const id = generateSafeUuid();
      expect(isValidUuid(id)).toBe(true);
      expect(id.charAt(14)).toBe("4");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
