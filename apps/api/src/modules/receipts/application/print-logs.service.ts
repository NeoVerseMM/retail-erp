import { Inject, Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { assertBranchAccess, hasBranchPermission } from "../../../common/domain/branch-scope.js";
import {
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import {
  PRINT_LOG_REPOSITORY_PORT,
  type PrintDocumentTypeValue,
  type PrintLogRecord,
  type PrintLogRepositoryPort,
} from "../domain/print-log.repository.js";

const VALID_PAPER_WIDTHS = new Set([58, 80, 210]);

export interface SerializedPrintLog {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly documentType: PrintDocumentTypeValue;
  readonly documentId: string;
  readonly printNumber: number;
  readonly isReprint: boolean;
  readonly printedById: string;
  readonly printedByName: string | null;
  readonly approvedById: string | null;
  readonly approvedByName: string | null;
  readonly paperWidthMm: number;
  readonly reason: string | null;
  readonly printedAt: string;
}

export function serializePrintLog(row: PrintLogRecord): SerializedPrintLog {
  return {
    ...row,
    printedAt: row.printedAt.toISOString(),
  };
}

@Injectable()
export class PrintLogsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(PRINT_LOG_REPOSITORY_PORT) private readonly printLogRepo: PrintLogRepositoryPort,
    private readonly approvalsFacade: ApprovalsFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async recordPrintLog(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly documentType: PrintDocumentTypeValue;
      readonly documentId: string;
      readonly paperWidthMm?: number;
      readonly reason?: string | null;
      readonly approvalToken?: string | null;
    },
  ): Promise<SerializedPrintLog> {
    assertBranchAccess(principal, input.branchId);
    const paperWidthMm = input.paperWidthMm ?? 80;
    if (!VALID_PAPER_WIDTHS.has(paperWidthMm)) {
      throw new ValidationDomainError(
        "paperWidthMm must be 58, 80, or 210.",
        "INVALID_PAPER_WIDTH",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const exists = await this.printLogRepo.verifyDocumentInBranch(
        principal.tenantId,
        input.branchId,
        input.documentType,
        input.documentId,
      );
      if (!exists) {
        throw new NotFoundDomainError(
          `Printable ${input.documentType} "${input.documentId}" was not found in this branch.`,
          "PRINT_DOCUMENT_NOT_FOUND",
        );
      }

      const printNumber = await this.printLogRepo.nextPrintNumberLocked(
        principal.tenantId,
        input.documentType,
        input.documentId,
      );
      const isReprint = printNumber > 1;
      let approvedById: string | null = null;

      if (isReprint && (input.documentType === "INVOICE" || input.documentType === "RECEIPT")) {
        if (hasBranchPermission(principal, input.branchId, "receipts.reprint")) {
          approvedById = principal.actorId;
        } else if (input.approvalToken?.trim()) {
          const consumed = await this.approvalsFacade.consumeExplicitApprovalInCurrentTx(
            principal,
            {
              action: "RECEIPT_REPRINT",
              branchId: input.branchId,
              binding: {
                documentType: input.documentType,
                documentId: input.documentId,
              },
              approvalToken: input.approvalToken,
              consumedEntityType: input.documentType,
              consumedEntityId: input.documentId,
            },
          );
          approvedById = consumed.approvedById;
        } else {
          throw new ForbiddenDomainError(
            "Manager PIN approval or receipts.reprint permission is required to reprint this document.",
            "REPRINT_APPROVAL_REQUIRED",
          );
        }
      }

      const created = await this.printLogRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        branchId: input.branchId,
        documentType: input.documentType,
        documentId: input.documentId,
        printNumber,
        isReprint,
        printedById: principal.actorId,
        approvedById,
        paperWidthMm,
        reason: input.reason?.trim() ? input.reason.trim() : null,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: isReprint ? "DOCUMENT_REPRINTED" : "DOCUMENT_PRINTED",
        entityType: input.documentType,
        entityId: input.documentId,
        newValues: {
          printLogId: created.id,
          printNumber: created.printNumber,
          isReprint: created.isReprint,
          paperWidthMm: created.paperWidthMm,
          approvedById: created.approvedById,
          reason: created.reason,
        },
        requestId: principal.requestId,
      });

      return serializePrintLog(created);
    });
  }

  async listPrintLogs(
    principal: StaffTenantContext,
    input: {
      readonly documentType: PrintDocumentTypeValue;
      readonly documentId: string;
    },
  ): Promise<{
    readonly printCount: number;
    readonly logs: readonly SerializedPrintLog[];
  }> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const logs = await this.printLogRepo.listByDocument(
        principal.tenantId,
        input.documentType,
        input.documentId,
      );
      if (logs[0]) {
        assertBranchAccess(principal, logs[0].branchId);
      }
      return {
        printCount: logs.length,
        logs: logs.map(serializePrintLog),
      };
    });
  }
}
