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

function extractJwtSubjectFromHeader(authHeader: string): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  const token = match?.[1]?.trim() ?? "";
  const segments = token.split(".");
  if (segments.length !== 3 || !segments[1]) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(segments[1], "base64url").toString("utf8")) as unknown;
    if (
      typeof payload === "object" &&
      payload !== null &&
      "sub" in payload &&
      typeof (payload as { sub?: unknown }).sub === "string"
    ) {
      const sub = (payload as { sub: string }).sub.trim();
      return sub.length > 0 ? sub : null;
    }
  } catch {
    return null;
  }

  return null;
}

function extractSelfSecurityTracker(req: Request, prefix: string): string {
  const authHeader =
    typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
  if (authHeader.length > 0) {
    const jwtSub = extractJwtSubjectFromHeader(authHeader);
    if (jwtSub) {
      return `${prefix}-sub:${jwtSub}`;
    }
    return `${prefix}-actor:${sha256ShortHash(authHeader)}`;
  }
  return `${prefix}-ip:${sha256ShortHash(req.ip ?? "anon")}`;
}

export function extractIdentityTracker(req: Request): string | undefined {
  const path = (req.originalUrl ?? req.url ?? "").toLowerCase();

  if (path.includes("/users/me/change-password")) {
    return extractSelfSecurityTracker(req, "change-password");
  }

  if (path.includes("/users/me/pos-pin")) {
    return extractSelfSecurityTracker(req, "pos-pin");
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

  if (path.includes("/auth/staff/pin-login")) {
    const domainCode =
      typeof body["domainCode"] === "string" ? body["domainCode"].trim().toUpperCase() : "";
    const membershipId =
      typeof body["membershipId"] === "string" ? body["membershipId"].trim().toLowerCase() : "";
    if (domainCode.length > 0 && membershipId.length > 0) {
      return `pin:${domainCode}:${membershipId}`;
    }
    return undefined;
  }

  if (path.includes("/auth/staff/pin-roster")) {
    const domainCode =
      typeof body["domainCode"] === "string" ? body["domainCode"].trim().toUpperCase() : "";
    const terminalId =
      typeof body["terminalId"] === "string" ? body["terminalId"].trim().toLowerCase() : "";
    if (domainCode.length > 0 && terminalId.length > 0) {
      return `pin-roster:${domainCode}:${terminalId}`;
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

  if (path.includes("/approvals") && !path.includes("/approvals/approvers")) {
    const approverMembershipId =
      typeof body["approverMembershipId"] === "string"
        ? body["approverMembershipId"].trim().toLowerCase()
        : "";
    if (approverMembershipId.length > 0) {
      return `approval:${approverMembershipId}`;
    }
    return undefined;
  }

  if (path.includes("/sales/discount-overrides")) {
    const approverEmail =
      typeof body["approverEmail"] === "string" ? body["approverEmail"].trim().toLowerCase() : "";
    if (approverEmail.length > 0) {
      return `override:${approverEmail}`;
    }
    const approverMembershipId =
      typeof body["approverMembershipId"] === "string"
        ? body["approverMembershipId"].trim().toLowerCase()
        : "";
    if (approverMembershipId.length > 0) {
      return `override:${approverMembershipId}`;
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
