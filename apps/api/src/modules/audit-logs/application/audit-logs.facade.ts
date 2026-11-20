import { Inject, Injectable } from "@nestjs/common";
import type { PaginatedResponse } from "@retail-erp/shared-utils";
import { sanitizeAuditObject } from "../../../common/application/audit-sanitizer.js";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import { requestCorrelationStorage } from "../../../common/application/request-context.store.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  AUDIT_LOG_REPOSITORY_PORT,
  type AuditActorType,
  type AuditLogEntry,
  type AuditLogRepositoryPort,
  type ListAuditLogsFilter,
} from "../domain/audit-log.repository.js";

export interface RecordAuditCommand {
  readonly tenantId: string;
  readonly actorId: string;
  readonly actorType: AuditActorType;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly oldValues?: Record<string, unknown> | null;
  readonly newValues?: Record<string, unknown> | null;
  readonly requestId?: string;
  readonly ipAddress?: string | null;
}

@Injectable()
export class AuditLogsFacade {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(AUDIT_LOG_REPOSITORY_PORT) private readonly auditLogRepo: AuditLogRepositoryPort,
  ) {}

  /**
   * Appends a tenant audit log inside the caller's active `UnitOfWork` transaction.
   * Sensitive secret/token/passcode keys (camelCase & snake_case) are redacted before persistence.
   */
  async recordInCurrentTx(command: RecordAuditCommand): Promise<void> {
    const correlation = requestCorrelationStorage.getStore();
    const requestId = command.requestId ?? correlation?.requestId ?? "system";
    const ipAddress =
      command.ipAddress !== undefined ? command.ipAddress : (correlation?.ipAddress ?? null);

    await this.auditLogRepo.append({
      tenantId: command.tenantId,
      actorId: command.actorId,
      actorType: command.actorType,
      action: command.action,
      entityType: command.entityType,
      entityId: command.entityId,
      oldValues: sanitizeAuditObject(command.oldValues),
      newValues: sanitizeAuditObject(command.newValues),
      requestId,
      ipAddress,
    });
  }

  async listAuditLogs(
    context: StaffTenantContext,
    filter: ListAuditLogsFilter,
  ): Promise<PaginatedResponse<AuditLogEntry>> {
    const { items, totalItems } = await this.unitOfWork.runInTenantTransaction(context, () =>
      this.auditLogRepo.listPaginated(filter),
    );

    return {
      data: items,
      meta: buildPaginationMeta(filter.page, filter.limit, totalItems),
    };
  }
}
