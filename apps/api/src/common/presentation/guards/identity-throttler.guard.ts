import { createHash } from "node:crypto";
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

function extractSelfSecurityTracker(req: Request, prefix: string): string {
  const authHeader =
    typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
  if (authHeader.length > 0) {
    return `${prefix}-actor:${sha256ShortHash(authHeader)}`;
  }
  return `${prefix}-ip:${sha256ShortHash(req.ip ?? req.socket?.remoteAddress ?? "anon")}`;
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
  limit: number;
}

const DEFAULT_THROTTLE_RULE: ThrottleRule = { ttl: 60_000, limit: 120 };
const IDENTITY_THROTTLE_RULE: ThrottleRule = { ttl: 60_000, limit: 15 };
export const MAX_TRACKED_BUCKETS = 10_000;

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
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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
    await this.consumeHit(
      this.defaultBuckets,
      `default:${scope}:${ipTracker}`,
      defaultRule,
      now,
      res,
    );

    const identityKey = extractIdentityTracker(req);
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
      this.cachedRedisStore = new RedisRateLimitStore(redisUrl);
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
      if (typeof res?.setHeader === "function") {
        res.setHeader("Retry-After", String(resetSeconds));
      }
      throw new RateLimitExceededException();
    }
  }
}
