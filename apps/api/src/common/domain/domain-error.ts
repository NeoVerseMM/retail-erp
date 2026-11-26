export abstract class DomainError extends Error {
  abstract readonly code: string;
  abstract readonly statusCode: number;
  readonly details?: ReadonlyArray<{
    readonly field?: string;
    readonly message: string;
    readonly code?: string;
  }>;

  protected constructor(
    message: string,
    details?: ReadonlyArray<{
      readonly field?: string;
      readonly message: string;
      readonly code?: string;
    }>,
  ) {
    super(message);
    this.name = new.target.name;
    this.details = details;
  }
}

export class BadRequestDomainError extends DomainError {
  readonly code: string;
  readonly statusCode = 400;

  constructor(
    message: string,
    code = "BAD_REQUEST",
    details?: ReadonlyArray<{
      readonly field?: string;
      readonly message: string;
      readonly code?: string;
    }>,
  ) {
    super(message, details);
    this.code = code;
  }
}

export class ValidationDomainError extends DomainError {
  readonly code: string;
  readonly statusCode = 422;

  constructor(
    message: string,
    code = "DOMAIN_VALIDATION_ERROR",
    details?: ReadonlyArray<{
      readonly field?: string;
      readonly message: string;
      readonly code?: string;
    }>,
  ) {
    super(message, details);
    this.code = code;
  }
}

export class UnauthorizedDomainError extends DomainError {
  readonly code: string;
  readonly statusCode = 401;

  constructor(message = "Authentication failed.", code = "UNAUTHORIZED") {
    super(message);
    this.code = code;
  }
}

export class AccountLockedDomainError extends DomainError {
  readonly code = "ACCOUNT_LOCKED";
  readonly statusCode = 423;

  constructor(message = "Account temporarily locked due to repeated failed attempts.") {
    super(message);
  }
}

export class ForbiddenDomainError extends DomainError {
  readonly code: string;
  readonly statusCode = 403;

  constructor(message = "You do not have permission to perform this action.", code = "FORBIDDEN") {
    super(message);
    this.code = code;
  }
}

export class NotFoundDomainError extends DomainError {
  readonly code: string;
  readonly statusCode = 404;

  constructor(message = "Resource not found.", code = "NOT_FOUND") {
    super(message);
    this.code = code;
  }
}

export class ConflictDomainError extends DomainError {
  readonly code: string;
  readonly statusCode = 409;

  constructor(
    message = "Resource conflict.",
    code = "CONFLICT",
    details?: ReadonlyArray<{
      readonly field?: string;
      readonly message: string;
      readonly code?: string;
    }>,
  ) {
    super(message, details);
    this.code = code;
  }
}
