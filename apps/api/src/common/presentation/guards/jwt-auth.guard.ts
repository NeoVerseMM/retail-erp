import { randomUUID } from "node:crypto";
import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import {
  AUTH_SESSION_VERIFIER_PORT,
  type AuthSessionVerifierPort,
  type JwtClaimsPayload,
} from "../../application/auth-session-verifier.port.js";
import { setRequestCorrelationTenant } from "../../application/request-context.store.js";
import { ForbiddenDomainError, UnauthorizedDomainError } from "../../domain/domain-error.js";
import type { TokenAudience } from "../../domain/tenant-context.js";
import {
  IS_PUBLIC_KEY,
  REQUIRED_AUDIENCE_KEY,
  type RequiredAudience,
} from "../decorators/auth.decorators.js";
import type { RequestWithContext } from "../http-request.types.js";

const EXPECTED_AUDIENCE_BY_ACTOR: Readonly<Record<RequiredAudience, TokenAudience>> = {
  STAFF: "retail-erp:staff",
  CUSTOMER: "retail-erp:portal",
  PLATFORM: "retail-erp:platform",
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(AUTH_SESSION_VERIFIER_PORT)
    private readonly sessionVerifier: AuthSessionVerifierPort,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new UnauthorizedDomainError("Missing bearer access token.", "MISSING_ACCESS_TOKEN");
    }

    const secret = this.configService.get<string>("JWT_ACCESS_SECRET");
    if (!secret) {
      throw new Error("JWT_ACCESS_SECRET must be configured.");
    }

    let claims: JwtClaimsPayload;
    try {
      claims = await this.jwtService.verifyAsync<JwtClaimsPayload>(token, {
        secret,
        algorithms: ["HS256"],
        issuer: "retail-erp-api",
      });
    } catch {
      throw new UnauthorizedDomainError("Invalid or expired access token.", "INVALID_ACCESS_TOKEN");
    }

    const expectedAud = EXPECTED_AUDIENCE_BY_ACTOR[claims.actorType];
    if (!expectedAud || claims.aud !== expectedAud) {
      throw new ForbiddenDomainError(
        "Access token audience is invalid for actor type.",
        "AUDIENCE_MISMATCH",
      );
    }

    const requiredAudiences = this.reflector.getAllAndOverride<readonly RequiredAudience[]>(
      REQUIRED_AUDIENCE_KEY,
      [context.getHandler(), context.getClass()],
    ) ?? ["STAFF"];

    if (!requiredAudiences.includes(claims.actorType)) {
      throw new ForbiddenDomainError(
        "Token audience is not permitted on this endpoint.",
        "AUDIENCE_MISMATCH",
      );
    }

    const requestId = request.requestId ?? randomUUID();
    request.principal = await this.sessionVerifier.resolveLivePrincipal(claims, requestId);
    if ("tenantId" in request.principal) {
      setRequestCorrelationTenant(request.principal.tenantId);
    }
    return true;
  }
}

function extractBearerToken(authHeader: string | undefined): string | undefined {
  if (!authHeader) {
    return undefined;
  }
  const [scheme, ...rest] = authHeader.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== "bearer" || rest.length !== 1) {
    return undefined;
  }
  const token = rest[0]?.trim();
  return token && token.length > 0 ? token : undefined;
}
