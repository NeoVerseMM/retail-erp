import { Inject, Injectable } from "@nestjs/common";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  RECEIPT_REPOSITORY_PORT,
  type ReceiptDetailRecord,
  type ReceiptRepositoryPort,
  type ReceiptSummaryRecord,
} from "../domain/receipt.repository.js";

@Injectable()
export class ReceiptsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(RECEIPT_REPOSITORY_PORT) private readonly receiptRepo: ReceiptRepositoryPort,
  ) {}

  async listReceipts(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly customerId?: string;
      readonly search?: string;
    },
  ): Promise<{
    readonly data: readonly ReceiptSummaryRecord[];
    readonly meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.receiptRepo.list({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        customerId: query.customerId,
        search: query.search,
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getReceipt(principal: StaffTenantContext, receiptId: string): Promise<ReceiptDetailRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const detail = await this.receiptRepo.findById(principal.tenantId, receiptId);
      if (!detail) {
        throw new NotFoundDomainError(`Receipt "${receiptId}" not found.`, "RECEIPT_NOT_FOUND");
      }
      assertBranchAccess(principal, detail.branchId);
      return detail;
    });
  }
}
