import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestCorrelationState {
  readonly requestId: string;
  readonly ipAddress?: string;
  tenantId?: string;
  dbKey?: string;
  errorCode?: string;
}

export const requestCorrelationStorage = new AsyncLocalStorage<RequestCorrelationState>();

export function setRequestCorrelationTenant(tenantId: string | undefined): void {
  const store = requestCorrelationStorage.getStore();
  const normalized = tenantId?.trim();
  if (store && normalized && normalized.length > 0) {
    store.tenantId = normalized;
  }
}

export function setRequestCorrelationDbKey(dbKey: string | undefined): void {
  const store = requestCorrelationStorage.getStore();
  const normalized = dbKey?.trim();
  if (store && normalized && normalized.length > 0) {
    store.dbKey = normalized;
  }
}

export function setRequestCorrelationErrorCode(errorCode: string | undefined): void {
  const store = requestCorrelationStorage.getStore();
  const normalized = errorCode?.trim();
  if (store && normalized && normalized.length > 0) {
    store.errorCode = normalized;
  }
}
