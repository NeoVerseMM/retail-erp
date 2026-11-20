export type AuditActorType = "STAFF" | "CUSTOMER" | "SYSTEM" | "AUTH_LOOKUP";

export interface RecordAuditLogInput {
  readonly tenantId: string;
  readonly actorId: string;
  readonly actorType: AuditActorType;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly oldValues?: Record<string, unknown> | null;
  readonly newValues?: Record<string, unknown> | null;
  readonly requestId: string;
  readonly ipAddress?: string | null;
}

export interface AuditLogEntry {
  readonly id: string;
  readonly tenantId: string;
  readonly actorId: string;
  readonly actorType: AuditActorType;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly oldValues: Record<string, unknown> | null;
  readonly newValues: Record<string, unknown> | null;
  readonly requestId: string;
  readonly ipAddress: string | null;
  readonly createdAt: Date;
}

export interface ListAuditLogsFilter {
  readonly entityType?: string;
  readonly entityId?: string;
  readonly action?: string;
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
}

export interface AuditLogRepositoryPort {
  append(input: RecordAuditLogInput): Promise<void>;
  listPaginated(filter: ListAuditLogsFilter): Promise<{
    readonly items: readonly AuditLogEntry[];
    readonly totalItems: number;
  }>;
}

export const AUDIT_LOG_REPOSITORY_PORT = Symbol("AUDIT_LOG_REPOSITORY_PORT");
