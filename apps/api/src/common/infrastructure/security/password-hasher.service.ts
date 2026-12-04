import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";
import { ValidationDomainError } from "../../domain/domain-error.js";

const PASSCODE_REGEX = /^\d{6,12}$/;
const POS_PIN_REGEX = /^\d{6,8}$/;
const STAFF_PASSWORD_MIN_LENGTH = 10;
const STAFF_PASSWORD_MAX_LENGTH = 128;
const REPEATED_CHAR_RUN_REGEX = /(.)\1{5,}/;

const WEAK_PASSWORD_DENYLIST = new Set([
  "password123",
  "password1234",
  "password12345",
  "password!1",
  "1234567890",
  "123456789012",
  "0123456789",
  "qwertyuiop",
  "qwerty1234",
  "qwerty12345",
  "admin12345",
  "admin123456",
  "administrator",
  "welcome123",
  "welcome1234",
  "letmein123",
  "changeme123",
  "changeme1234",
  "iloveyou123",
  "retailerp123",
  "duwunstar123",
]);

function hasSequentialPasswordRun(password: string, minRun = 5): boolean {
  const lower = password.toLowerCase();
  let asc = 1;
  let desc = 1;
  for (let i = 1; i < lower.length; i += 1) {
    const diff = lower.charCodeAt(i) - lower.charCodeAt(i - 1);
    asc = diff === 1 ? asc + 1 : 1;
    desc = diff === -1 ? desc + 1 : 1;
    if (asc >= minRun || desc >= minRun) {
      return true;
    }
  }
  const keyboardRows = ["qwertyuiop", "poiuytrewq", "asdfghjkl", "lkjhgfdsa", "zxcvbnm", "mnbvcxz"];
  for (const row of keyboardRows) {
    for (let i = 0; i <= row.length - minRun; i += 1) {
      if (lower.includes(row.slice(i, i + minRun))) {
        return true;
      }
    }
  }
  return false;
}

function isWeakNumericPasscode(passcode: string): boolean {
  if (/^(\d)\1+$/.test(passcode)) {
    return true;
  }

  let ascending = true;
  let descending = true;
  for (let i = 1; i < passcode.length; i += 1) {
    const prev = Number(passcode[i - 1]);
    const curr = Number(passcode[i]);
    if (curr !== (prev + 1) % 10) ascending = false;
    if (curr !== (prev + 9) % 10) descending = false;
  }
  return ascending || descending;
}

@Injectable()
export class PasswordHasherService {
  async hashSecret(secret: string): Promise<string> {
    return hash(secret, {
      algorithm: 2, // Algorithm.Argon2id
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verifySecret(hashed: string, plain: string): Promise<boolean> {
    try {
      return await verify(hashed, plain);
    } catch {
      return false;
    }
  }

  validatePasscodeFormat(passcode: string): void {
    if (!PASSCODE_REGEX.test(passcode)) {
      throw new ValidationDomainError(
        "Passcode must be between 6 and 12 digits.",
        "INVALID_PASSCODE_FORMAT",
      );
    }
    if (isWeakNumericPasscode(passcode)) {
      throw new ValidationDomainError(
        "Passcode cannot use repeated or sequential digits.",
        "WEAK_PASSCODE",
      );
    }
  }

  validatePosPinFormat(pin: string): void {
    if (!POS_PIN_REGEX.test(pin)) {
      throw new ValidationDomainError(
        "Staff POS PIN must be between 6 and 8 digits.",
        "INVALID_PIN_FORMAT",
      );
    }
    if (isWeakNumericPasscode(pin)) {
      throw new ValidationDomainError(
        "Staff POS PIN cannot use repeated or sequential digits.",
        "WEAK_PIN",
      );
    }
  }

  validateStaffPasswordStrength(password: string): void {
    if (
      password.length < STAFF_PASSWORD_MIN_LENGTH ||
      password.length > STAFF_PASSWORD_MAX_LENGTH
    ) {
      throw new ValidationDomainError(
        "Password must be between 10 and 128 characters.",
        "WEAK_PASSWORD",
      );
    }
    if (REPEATED_CHAR_RUN_REGEX.test(password)) {
      throw new ValidationDomainError(
        "Password cannot contain 6 or more repeated characters in a row.",
        "WEAK_PASSWORD",
      );
    }
    if (hasSequentialPasswordRun(password)) {
      throw new ValidationDomainError(
        "Password cannot contain long sequential or keyboard character runs.",
        "WEAK_PASSWORD",
      );
    }
    if (WEAK_PASSWORD_DENYLIST.has(password.trim().toLowerCase())) {
      throw new ValidationDomainError(
        "Password is too common and has appeared in known breaches.",
        "WEAK_PASSWORD",
      );
    }
    const classCount = [
      /[a-z]/.test(password),
      /[A-Z]/.test(password),
      /\d/.test(password),
      /[^a-zA-Z0-9]/.test(password),
    ].filter(Boolean).length;
    if (classCount < 2) {
      throw new ValidationDomainError(
        "Password must include at least two character classes (uppercase, lowercase, numbers, or symbols).",
        "WEAK_PASSWORD",
      );
    }
  }

  generateOpaqueToken(bytes = 48): string {
    return randomBytes(bytes).toString("base64url");
  }

  sha256Hex(value: string): string {
    return createHash("sha256").update(value).digest("hex");
  }
}
