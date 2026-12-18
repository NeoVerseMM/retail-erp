import { createHmac } from "node:crypto";
import { expect, type Page } from "@playwright/test";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.replace(/[\s=-]/g, "").toUpperCase();
  let bits = "";
  for (const char of cleaned) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) {
      throw new Error("Invalid base32 TOTP secret");
    }
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30s) matching the API's Master Admin MFA verifier. */
export function generateTotp(secret: string, atMs: number = Date.now()): string {
  const counter = Math.floor(atMs / 1000 / 30);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", decodeBase32(secret)).update(counterBuffer).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);
  return (binary % 1_000_000).toString().padStart(6, "0");
}

export interface PlatformAdminCredentials {
  readonly email: string;
  readonly password: string;
  readonly totpSecret: string;
}

/** Master Admin credentials come from the environment so no secret is committed. */
export function readPlatformAdminCredentials(): PlatformAdminCredentials | null {
  const email = process.env["E2E_PLATFORM_EMAIL"];
  const password = process.env["E2E_PLATFORM_PASSWORD"];
  const totpSecret = process.env["E2E_PLATFORM_TOTP_SECRET"];
  if (!email || !password || !totpSecret) {
    return null;
  }
  return { email, password, totpSecret };
}

export async function loginPlatformAdmin(
  page: Page,
  credentials: PlatformAdminCredentials,
): Promise<void> {
  await page.goto("/login/platform");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("platform-email-input").fill(credentials.email);
  await page.getByTestId("platform-password-input").fill(credentials.password);
  await page.getByTestId("platform-mfa-input").fill(generateTotp(credentials.totpSecret));
  await page.getByTestId("platform-login-submit").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
  await expect(page.getByTestId("platform-login-form")).toHaveCount(0);
}
