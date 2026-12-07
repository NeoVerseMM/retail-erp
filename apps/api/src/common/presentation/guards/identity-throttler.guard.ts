import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Optional,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { MetricsRegistryService } from "../../infrastructure/observability/metrics-registry.service.js";
import { RedisRateLimitStore } from "../../infrastructure/security/redis-rate-limit.store.js";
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

/**
 * Verifies an HS256 JWT signature and `exp` without external DB I/O so rotating access tokens
 * via `/auth/refresh` cannot reset per-actor self-security rate limits (`AUD-P1-02`).
 * Never trusts unverified claims — forged tokens return `null` and fall back to raw header hash.
 */
function extractVerifiedJwtSub(authHeader: string, jwtSecret?: string): string | null {
  if (!jwtSecret || jwtSecret.length === 0) {
    return null;
  }
  const match = /^Bearer\s+([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/i.exec(
    authHeader.trim(),
  );
  if (!match || !match[1] || !match[2] || !match[3]) {
    return null;
  }

  try {
    const headerJson = JSON.parse(Buffer.from(match[1], "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    if (headerJson["alg"] !== "HS256") {
      return null;
    }

    const signingInput = `${match[1]}.${match[2]}`;
    const expectedSig = createHmac("sha256", jwtSecret).update(signingInput, "utf8").digest();
    const providedSig = Buffer.from(match[3], "base64url");
    if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
      return null;
    }

    const payloadJson = JSON.parse(Buffer.from(match[2], "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    const exp = payloadJson["exp"];
    if (typeof exp === "number" && exp * 1000 <= Date.now()) {
      return null;
    }
    const sub = payloadJson["sub"];
    return typeof sub === "string" && sub.trim().length > 0 ? sub.trim() : null;
  } catch {
    return null;
  }
}

function extractSelfSecurityTracker(req: Request, prefix: string, jwtSecret?: string): string {
  const authHeader =
    typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
  if (authHeader.length > 0) {
    const verifiedSub = extractVerifiedJwtSub(authHeader, jwtSecret);
    if (verifiedSub) {
      return `${prefix}-actor:${sha256ShortHash(verifiedSub)}`;
    }
    return `${prefix}-actor:${sha256ShortHash(authHeader)}`;
  }
  return `${prefix}-ip:${sha256ShortHash(req.ip ?? req.socket?.remoteAddress ?? "anon")}`;
}

export function extractIdentityTracker(req: Request, jwtSecret?: string): string | undefined {
  const rawPath = (req.originalUrl ?? req.url ?? "").split("?")[0] ?? "";
  const path = rawPath.toLowerCase();
  const method = (req.method ?? "GET").toUpperCase();

  if (path.includes("/users/me/change-password")) {
    return extractSelfSecurityTracker(req, "change-password", jwtSecret);
  }

  if (path.includes("/users/me/pos-pin")) {
    return extractSelfSecurityTracker(req, "pos-pin", jwtSecret);
  }

  if (path.includes("/users/me/mfa/enroll")) {
    return extractSelfSecurityTracker(req, "mfa-enroll", jwtSecret);
  }

  if (path.includes("/users/me/mfa/confirm")) {
    return extractSelfSecurityTracker(req, "mfa-confirm", jwtSecret);
  }

  if (path.includes("/users/me/mfa/disable")) {
    return extractSelfSecurityTracker(req, "mfa-disable", jwtSecret);
  }

  if (path.includes("/users/me/revoke-all-sessions")) {
    return extractSelfSecurityTracker(req, "revoke-sessions", jwtSecret);
  }

  if (path.includes("/auth/staff/accept-invitation")) {
    return extractSelfSecurityTracker(req, "accept-invitation", jwtSecret);
  }

  if (
    path.includes("/customers/") &&
    path.endsWith("/portal-access") &&
    (method === "POST" || method === "PATCH")
  ) {
    return extractSelfSecurityTracker(req, "customer-portal-access", jwtSecret);
  }

  if (path.includes("/users/") && path.endsWith("/pos-pin") && method === "PUT") {
    return extractSelfSecurityTracker(req, "admin-pos-pin", jwtSecret);
  }

  if (path.endsWith("/api/v1/users") && method === "POST") {
    return extractSelfSecurityTracker(req, "create-staff-user", jwtSecret);
  }

  const body = req.body as Record<string, unknown> | undefined;

  if (path.endsWith("/auth/refresh") || path.endsWith("/auth/portal/refresh")) {
    const cookies = (req as Request & { cookies?: Record<string, unknown> }).cookies ?? {};
    const cookieToken =
      typeof cookies["__Host-staff_rt"] === "string"
        ? cookies["__Host-staff_rt"].trim()
        : typeof cookies["staff_rt"] === "string"
          ? cookies["staff_rt"].trim()
          : "";
    const bodyToken =
      body && typeof body === "object" && typeof body["refreshToken"] === "string"
        ? body["refreshToken"].trim()
        : "";
    const rawRefresh = cookieToken || bodyToken;
    if (rawRefresh.length > 0) {
      return `refresh:${sha256ShortHash(rawRefresh)}`;
    }
    return undefined;
  }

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
    return extractSelfSecurityTracker(req, "override", jwtSecret);
  }

  return undefined;
}

interface RateLimitBucket {
  count: number;
  expiresAt: number;
  limit: number;
}

const DEFAULT_THROTTLE_RULE: ThrottleRule = { ttl: 60_000, limit: 120 };
const IDENTITY_THROTTLE_RULE: ThrottleRule = { ttl: 60_000, limit: 15 };
export const MAX_TRACKED_BUCKETS = 10_000;

function isHealthProbePath(req: Request, controllerName: string): boolean {
  if (controllerName === "HealthController") {
    return true;
  }
  const cleanPath = ((req.originalUrl ?? req.url ?? "").split("?")[0] ?? "")
    .toLowerCase()
    .replace(/\/+$/, "");
  return cleanPath === "/api/v1/health" || cleanPath === "/api/v1/health/ready";
}

function evictBucketIfNeeded(
  buckets: Map<string, RateLimitBucket>,
  incomingKey: string,
  now: number,
): void {
  const existing = buckets.get(incomingKey);
  if (existing && existing.expiresAt > now) {
    return;
  }
  if (existing) {
    buckets.delete(incomingKey);
  }
  if (buckets.size < MAX_TRACKED_BUCKETS) {
    return;
  }

  for (const [bucketKey, bucket] of buckets) {
    if (bucket.expiresAt <= now) {
      buckets.delete(bucketKey);
    }
  }
  if (buckets.size < MAX_TRACKED_BUCKETS) {
    return;
  }

  let nonThrottledVictimKey: string | undefined;
  let nonThrottledMinCount = Number.POSITIVE_INFINITY;
  let fallbackVictimKey: string | undefined;
  let fallbackMinCount = Number.POSITIVE_INFINITY;

  for (const [bucketKey, bucket] of buckets) {
    const isThrottled = bucket.count > bucket.limit;
    if (!isThrottled && bucket.count < nonThrottledMinCount) {
      nonThrottledMinCount = bucket.count;
      nonThrottledVictimKey = bucketKey;
      if (nonThrottledMinCount <= 1) {
        break;
      }
    }
    if (bucket.count < fallbackMinCount) {
      fallbackMinCount = bucket.count;
      fallbackVictimKey = bucketKey;
    }
  }

  const victimKey = nonThrottledVictimKey ?? fallbackVictimKey;
  if (victimKey !== undefined) {
    buckets.delete(victimKey);
  }
}

@Injectable()
export class IdentityThrottlerGuard implements CanActivate {
  private readonly defaultBuckets = new Map<string, RateLimitBucket>();
  private readonly identityBuckets = new Map<string, RateLimitBucket>();
  private cachedRedisUrl: string | undefined;
  private cachedRedisStore: RedisRateLimitStore | undefined;

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Optional() @Inject(ConfigService) private readonly configService?: ConfigService,
    @Optional() @Inject(RedisRateLimitStore) private readonly redisStore?: RedisRateLimitStore,
    @Optional() private readonly metricsRegistry?: MetricsRegistryService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const controllerName = context.getClass().name;

    if (isHealthProbePath(req, controllerName)) {
      return true;
    }

    const overrides = this.reflector.getAllAndOverride<ThrottleOverrides>(THROTTLE_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const defaultRule = overrides?.default ?? DEFAULT_THROTTLE_RULE;
    const identityRule = overrides?.identity ?? IDENTITY_THROTTLE_RULE;
    const scope = `${controllerName}:${context.getHandler().name}`;
    const now = Date.now();

    const ipTracker = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    await this.consumeHit(
      this.defaultBuckets,
      `default:${scope}:${ipTracker}`,
      defaultRule,
      now,
      res,
    );

    const jwtSecret = this.configService?.get<string>("JWT_ACCESS_SECRET")?.trim();
    const identityKey = extractIdentityTracker(req, jwtSecret);
    if (identityKey) {
      await this.consumeHit(
        this.identityBuckets,
        `identity:${scope}:${identityKey}`,
        identityRule,
        now,
        res,
      );
    }

    return true;
  }

  private getRedisStore(): RedisRateLimitStore | undefined {
    if (this.redisStore) {
      return this.redisStore;
    }
    const redisUrl = this.configService?.get<string>("REDIS_URL")?.trim() ?? "";
    if (redisUrl.length === 0) {
      return undefined;
    }
    if (!this.cachedRedisStore || this.cachedRedisUrl !== redisUrl) {
      this.cachedRedisUrl = redisUrl;
      this.cachedRedisStore = new RedisRateLimitStore(redisUrl, undefined, this.metricsRegistry);
    }
    return this.cachedRedisStore;
  }

  private async consumeHit(
    buckets: Map<string, RateLimitBucket>,
    key: string,
    rule: ThrottleRule,
    now: number,
    res: Response,
  ): Promise<void> {
    const store = this.getRedisStore();
    const redisResult = store ? await store.consume(`rl:${key}`, rule.ttl, now) : null;

    let count: number;
    let expiresAt: number;
    if (redisResult) {
      count = redisResult.count;
      expiresAt = redisResult.resetAt;
    } else {
      evictBucketIfNeeded(buckets, key, now);
      const existing = buckets.get(key);
      const bucket: RateLimitBucket =
        existing && existing.expiresAt > now
          ? existing
          : { count: 0, expiresAt: now + rule.ttl, limit: rule.limit };

      bucket.count += 1;
      bucket.limit = rule.limit;
      buckets.set(key, bucket);
      count = bucket.count;
      expiresAt = bucket.expiresAt;
    }

    const resetSeconds = Math.max(1, Math.ceil((expiresAt - now) / 1000));
    const remaining = Math.max(0, rule.limit - count);

    if (typeof res?.setHeader === "function") {
      res.setHeader("X-RateLimit-Limit", String(rule.limit));
      res.setHeader("X-RateLimit-Remaining", String(remaining));
      res.setHeader("X-RateLimit-Reset", String(resetSeconds));
    }

    if (count > rule.limit) {
      this.metricsRegistry?.recordRateLimitRejection();
      if (typeof res?.setHeader === "function") {
        res.setHeader("Retry-After", String(resetSeconds));
      }
      throw new RateLimitExceededException();
    }
  }
}
