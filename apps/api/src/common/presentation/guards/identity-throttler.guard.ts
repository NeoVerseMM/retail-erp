import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ThrottlerGuard, type ThrottlerRequest } from "@nestjs/throttler";
import type { Request } from "express";

function normalizeThrottlePhone(rawPhone: string): string {
  return rawPhone.trim().replace(/[\s()-]/g, "");
}

function sha256ShortHash(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 16);
}

export function extractIdentityTracker(req: Request): string | undefined {
  const path = (req.originalUrl ?? req.url ?? "").toLowerCase();

  if (path.includes("/users/me/change-password")) {
    const authHeader =
      typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
    if (authHeader.length > 0) {
      return `change-password-actor:${sha256ShortHash(authHeader)}`;
    }
    return `change-password-ip:${sha256ShortHash(req.ip ?? "anon")}`;
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== "object") {
    return undefined;
  }

  if (path.includes("/auth/portal/login")) {
    const tenantCode =
      typeof body["tenantCode"] === "string" ? body["tenantCode"].trim().toUpperCase() : "";
    const phone = typeof body["phone"] === "string" ? normalizeThrottlePhone(body["phone"]) : "";
    if (tenantCode.length > 0 && phone.length > 0) {
      return `portal:${tenantCode}:${phone}`;
    }
    return undefined;
  }

  if (path.includes("/auth/staff/login")) {
    const domainCode =
      typeof body["domainCode"] === "string" ? body["domainCode"].trim().toUpperCase() : "";
    const email = typeof body["email"] === "string" ? body["email"].trim().toLowerCase() : "";
    if (email.length > 0 && domainCode.length > 0) {
      return `staff:${domainCode}:${email}`;
    }
    if (email.length > 0) {
      return `staff:${email}`;
    }
    return undefined;
  }

  if (path.includes("/sales/discount-overrides")) {
    const approverEmail =
      typeof body["approverEmail"] === "string" ? body["approverEmail"].trim().toLowerCase() : "";
    if (approverEmail.length > 0) {
      return `override:${approverEmail}`;
    }
    const authHeader =
      typeof req.headers.authorization === "string"
        ? req.headers.authorization
        : (req.ip ?? "anon");
    return `override-actor:${sha256ShortHash(authHeader)}`;
  }

  return undefined;
}

@Injectable()
export class IdentityThrottlerGuard extends ThrottlerGuard {
  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== "identity") {
      return super.handleRequest(requestProps);
    }

    const req = requestProps.context.switchToHttp().getRequest<Request>();
    const identityKey = extractIdentityTracker(req);
    if (!identityKey) {
      return true;
    }

    return super.handleRequest({
      ...requestProps,
      getTracker: async () => identityKey,
    });
  }
}
