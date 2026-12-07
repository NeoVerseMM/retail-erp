import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const LEGACY_ENVELOPE_PREFIX = "v1";
const ENVELOPE_PREFIX = "v2";
const HKDF_INFO = Buffer.from("retail-erp:totp-mfa:v2", "utf8");

function deriveLegacyAesKeyV1(keyMaterial: string): Buffer {
  return createHash("sha256").update(keyMaterial, "utf8").digest();
}

function deriveHkdfAesKeyV2(keyMaterial: string, salt: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", Buffer.from(keyMaterial, "utf8"), salt, HKDF_INFO, 32));
}

export function generateBase32Secret(numBytes = 20): string {
  const bytes = randomBytes(numBytes);
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31] ?? "";
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31] ?? "";
  }

  return output;
}

export function decodeBase32(encoded: string): Buffer {
  const cleaned = encoded.toUpperCase().replace(/=+$/g, "").replace(/\s+/g, "");
  if (cleaned.length === 0) {
    throw new Error("TOTP secret must not be empty.");
  }

  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error("Invalid Base32 character in TOTP secret.");
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(out);
}

export function computeTotpAtCounter(base32Secret: string, counter: number): string {
  const secretBuffer = decodeBase32(base32Secret);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = createHmac("sha1", secretBuffer).update(counterBuf).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
    (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
    ((hmac[offset + 3] ?? 0) & 0xff);

  const otp = binary % 10 ** TOTP_DIGITS;
  return otp.toString().padStart(TOTP_DIGITS, "0");
}

export function generateTotpCode(base32Secret: string, timestampMs = Date.now()): string {
  const counter = Math.floor(timestampMs / 1000 / TOTP_STEP_SECONDS);
  return computeTotpAtCounter(base32Secret, counter);
}

export function verifyTotpWithCounter(
  base32Secret: string,
  candidateCode: string,
  timestampMs = Date.now(),
  windowSteps = 1,
): number | null {
  if (!/^\d{6}$/.test(candidateCode)) {
    return null;
  }

  const candidateBuf = Buffer.from(candidateCode, "utf8");
  const currentCounter = Math.floor(timestampMs / 1000 / TOTP_STEP_SECONDS);
  let matchedCounter: number | null = null;

  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const counter = currentCounter + delta;
    if (counter < 0) {
      continue;
    }
    const expectedBuf = Buffer.from(computeTotpAtCounter(base32Secret, counter), "utf8");
    if (expectedBuf.length === candidateBuf.length && timingSafeEqual(expectedBuf, candidateBuf)) {
      matchedCounter = counter;
    }
  }

  return matchedCounter;
}

export function verifyTotp(
  base32Secret: string,
  candidateCode: string,
  timestampMs = Date.now(),
  windowSteps = 1,
): boolean {
  return verifyTotpWithCounter(base32Secret, candidateCode, timestampMs, windowSteps) !== null;
}

export function encryptTotpSecret(plainBase32Secret: string, keyMaterial: string): string {
  if (!keyMaterial || keyMaterial.length < 16) {
    throw new Error("MFA encryption key material must be configured.");
  }
  const salt = randomBytes(16);
  const key = deriveHkdfAesKeyV2(keyMaterial, salt);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainBase32Secret.trim().toUpperCase(), "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}:${salt.toString("hex")}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptTotpSecret(envelope: string, keyMaterial: string): string {
  const parts = envelope.split(":");
  const version = parts[0];

  if (version === ENVELOPE_PREFIX && parts.length === 5) {
    const salt = Buffer.from(parts[1] ?? "", "hex");
    const iv = Buffer.from(parts[2] ?? "", "hex");
    const authTag = Buffer.from(parts[3] ?? "", "hex");
    const ciphertext = Buffer.from(parts[4] ?? "", "hex");
    if (salt.length !== 16 || iv.length !== 12 || authTag.length !== 16) {
      throw new Error("Malformed v2 encrypted TOTP envelope.");
    }
    const key = deriveHkdfAesKeyV2(keyMaterial, salt);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  }

  if (version === LEGACY_ENVELOPE_PREFIX && parts.length === 4) {
    const iv = Buffer.from(parts[1] ?? "", "hex");
    const authTag = Buffer.from(parts[2] ?? "", "hex");
    const ciphertext = Buffer.from(parts[3] ?? "", "hex");
    const key = deriveLegacyAesKeyV1(keyMaterial);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  }

  throw new Error("Unsupported encrypted TOTP envelope format.");
}

@Injectable()
export class TotpMfaService {
  constructor(private readonly configService: ConfigService) {}

  encryptSecret(plainBase32Secret: string): string {
    return encryptTotpSecret(plainBase32Secret, this.resolveEncryptionKey());
  }

  verifyEncryptedTotp(encryptedEnvelope: string, code: string, timestampMs = Date.now()): boolean {
    return this.verifyEncryptedTotpWithCounter(encryptedEnvelope, code, timestampMs) !== null;
  }

  verifyEncryptedTotpWithCounter(
    encryptedEnvelope: string,
    code: string,
    timestampMs = Date.now(),
  ): number | null {
    try {
      const plainSecret = decryptTotpSecret(encryptedEnvelope, this.resolveEncryptionKey());
      return verifyTotpWithCounter(plainSecret, code, timestampMs, 1);
    } catch {
      return null;
    }
  }

  private resolveEncryptionKey(): string {
    const mfaKey = this.configService.get<string>("MFA_ENCRYPTION_KEY")?.trim();
    if (mfaKey && mfaKey.length > 0) {
      return mfaKey;
    }
    const nodeEnv = this.configService.get<string>("NODE_ENV") ?? "development";
    if (nodeEnv === "production" || nodeEnv === "staging" || nodeEnv === "uat") {
      throw new Error("MFA_ENCRYPTION_KEY must be configured in uat, staging, and production.");
    }
    const fallback = this.configService.get<string>("JWT_ACCESS_SECRET")?.trim();
    if (!fallback) {
      throw new Error("MFA_ENCRYPTION_KEY or JWT_ACCESS_SECRET must be configured.");
    }
    return fallback;
  }
}
