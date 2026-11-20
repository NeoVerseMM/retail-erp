import { BadRequestException } from "@nestjs/common";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/shared-utils";
import type { RequestWithContext } from "./http-request.types.js";

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function extractRequiredIdempotencyKey(req: RequestWithContext): string {
  const rawHeader = req.headers[IDEMPOTENCY_KEY_HEADER];
  const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const trimmed = candidate?.trim();

  if (!trimmed || !IDEMPOTENCY_KEY_PATTERN.test(trimmed)) {
    throw new BadRequestException({
      code: "IDEMPOTENCY_KEY_REQUIRED",
      message:
        "A valid Idempotency-Key header (8-128 alphanumeric, '-', '_', '.', ':' characters) is required.",
    });
  }

  return trimmed;
}
