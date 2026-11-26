import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";
import { ValidationDomainError } from "../../domain/domain-error.js";

const PASSCODE_REGEX = /^\d{6,12}$/;
const POS_PIN_REGEX = /^\d{4,8}$/;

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
        "Staff POS PIN must be between 4 and 8 digits.",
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

  generateOpaqueToken(bytes = 48): string {
    return randomBytes(bytes).toString("base64url");
  }

  sha256Hex(value: string): string {
    return createHash("sha256").update(value).digest("hex");
  }
}
