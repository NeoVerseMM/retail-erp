const BYTE_TO_HEX: string[] = [];
for (let i = 0; i < 256; ++i) {
  BYTE_TO_HEX.push((i + 0x100).toString(16).slice(1));
}

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Universal safe UUID v4 generator.
 * Operates reliably across Node.js, modern browsers (secure contexts),
 * and non-secure HTTP contexts on local area networks (where window.crypto.randomUUID is undefined).
 */
export function generateSafeUuid(): string {
  // 1. Try standard crypto.randomUUID() if supported in current context
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }

  // 2. Fall back to crypto.getRandomValues() if available (Web Crypto API in non-secure HTTP context)
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    // Set UUID v4 version (0100xxxx -> bits 4-7 set to 0100)
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    // Set UUID v4 variant (10xxxxxx -> bits 6-7 set to 10)
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;

    return (
      BYTE_TO_HEX[bytes[0]!]! +
      BYTE_TO_HEX[bytes[1]!]! +
      BYTE_TO_HEX[bytes[2]!]! +
      BYTE_TO_HEX[bytes[3]!]! +
      "-" +
      BYTE_TO_HEX[bytes[4]!]! +
      BYTE_TO_HEX[bytes[5]!]! +
      "-" +
      BYTE_TO_HEX[bytes[6]!]! +
      BYTE_TO_HEX[bytes[7]!]! +
      "-" +
      BYTE_TO_HEX[bytes[8]!]! +
      BYTE_TO_HEX[bytes[9]!]! +
      "-" +
      BYTE_TO_HEX[bytes[10]!]! +
      BYTE_TO_HEX[bytes[11]!]! +
      BYTE_TO_HEX[bytes[12]!]! +
      BYTE_TO_HEX[bytes[13]!]! +
      BYTE_TO_HEX[bytes[14]!]! +
      BYTE_TO_HEX[bytes[15]!]!
    );
  }

  // 3. Fallback for environments lacking Web Crypto
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Alias for generateSafeUuid */
export const generateUuid = generateSafeUuid;

/** Validates whether a string conforms to the RFC-4122 UUID v4 specification */
export function isValidUuid(id: string): boolean {
  return typeof id === "string" && UUID_V4_REGEX.test(id);
}
