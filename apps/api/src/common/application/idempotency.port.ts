export interface IdempotentExecutionResult<T> {
  readonly replayed: boolean;
  readonly statusCode: number;
  readonly data: T;
}

export interface IdempotencyPort {
  executeIdempotent<T>(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly endpoint: string;
    readonly idempotencyKey: string;
    readonly payload: unknown;
    readonly successStatusCode: number;
    readonly work: () => Promise<T>;
  }): Promise<IdempotentExecutionResult<T>>;
}

export const IDEMPOTENCY_PORT = Symbol("IDEMPOTENCY_PORT");
