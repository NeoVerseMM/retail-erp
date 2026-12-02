import { createHash } from "node:crypto";
import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import {
  RateLimitExceededException,
  THROTTLE_METADATA_KEY,
  type ThrottleOverrides,
  type ThrottleRule,
} from "./throttle.decorator.js";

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

interface RateLimitBucket {
  count: number;
  expiresAt: number;
}

const DEFAULT_THROTTLE_RULE: ThrottleRule = { ttl: 60_000, limit: 120 };
const IDENTITY_THROTTLE_RULE: ThrottleRule = { ttl: 60_000, limit: 15 };
const MAX_TRACKED_BUCKETS = 10_000;

@Injectable()
export class IdentityThrottlerGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== "http") {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const overrides = this.reflector.getAllAndOverride<ThrottleOverrides>(THROTTLE_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const defaultRule = overrides?.default ?? DEFAULT_THROTTLE_RULE;
    const identityRule = overrides?.identity ?? IDENTITY_THROTTLE_RULE;
    const scope = `${context.getClass().name}:${context.getHandler().name}`;
    const now = Date.now();

    const ipTracker = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    this.consumeHit(`default:${scope}:${ipTracker}`, defaultRule, now, res);

    const identityKey = extractIdentityTracker(req);
    if (identityKey) {
      this.consumeHit(`identity:${scope}:${identityKey}`, identityRule, now, res);
    }

    return true;
  }

  private consumeHit(key: string, rule: ThrottleRule, now: number, res: Response): void {
    if (this.buckets.size >= MAX_TRACKED_BUCKETS) {
      for (const [bucketKey, bucket] of this.buckets) {
        if (bucket.expiresAt <= now) {
          this.buckets.delete(bucketKey);
        }
      }
      if (this.buckets.size >= MAX_TRACKED_BUCKETS) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
    }

    const existing = this.buckets.get(key);
    const bucket: RateLimitBucket =
      existing && existing.expiresAt > now ? existing : { count: 0, expiresAt: now + rule.ttl };

    bucket.count += 1;
    this.buckets.set(key, bucket);

    const resetSeconds = Math.max(1, Math.ceil((bucket.expiresAt - now) / 1000));
    const remaining = Math.max(0, rule.limit - bucket.count);

    if (typeof res?.setHeader === "function") {
      res.setHeader("X-RateLimit-Limit", String(rule.limit));
      res.setHeader("X-RateLimit-Remaining", String(remaining));
      res.setHeader("X-RateLimit-Reset", String(resetSeconds));
    }

    if (bucket.count > rule.limit) {
      if (typeof res?.setHeader === "function") {
        res.setHeader("Retry-After", String(resetSeconds));
      }
      throw new RateLimitExceededException();
    }
  }
}
