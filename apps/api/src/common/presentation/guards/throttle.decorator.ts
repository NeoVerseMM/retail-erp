import { HttpException, HttpStatus, SetMetadata } from "@nestjs/common";

export interface ThrottleRule {
  readonly ttl: number;
  readonly limit: number;
}

export interface ThrottleOverrides {
  readonly default?: ThrottleRule;
  readonly identity?: ThrottleRule;
  readonly tenant?: ThrottleRule;
}

export const THROTTLE_METADATA_KEY = "retail_erp:throttle";

export const Throttle = (overrides: ThrottleOverrides): MethodDecorator & ClassDecorator =>
  SetMetadata(THROTTLE_METADATA_KEY, overrides);

export class RateLimitExceededException extends HttpException {
  constructor(message = "Too many requests. Please try again later.") {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}
