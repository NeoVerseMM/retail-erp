import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestCorrelationState {
  readonly requestId: string;
  readonly ipAddress?: string;
}

export const requestCorrelationStorage = new AsyncLocalStorage<RequestCorrelationState>();
