import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { extractRequiredIdempotencyKey } from "../../../common/presentation/idempotency.helper.js";
import {
  DailyClosingsService,
  type DailyClosingPreviewResult,
  type SerializedDailyClosingDetail,
} from "../application/daily-closings.service.js";
import type { DailyClosingRecord } from "../domain/cash-management.repository.js";
import {
  ConfirmDailyClosingDto,
  DailyClosingDetailDto,
  DailyClosingPreviewDto,
  DailyClosingPreviewQueryDto,
  DailyClosingSummaryDto,
  ListDailyClosingsQueryDto,
  PaginatedDailyClosingsResponseDto,
  ReopenDailyClosingDto,
} from "./daily-closings.dto.js";

function toSummaryDto(row: DailyClosingRecord): DailyClosingSummaryDto {
  return {
    id: row.id,
    branchId: row.branchId,
    branchCode: row.branchCode,
    branchName: row.branchName,
    closingNumber: row.closingNumber,
    businessDate: row.businessDate,
    status: row.status,
    currencyCode: row.currencyCode,
    totalSales: row.totalSales,
    cashSales: row.cashSales,
    mmqrSales: row.mmqrSales,
    kpaySales: row.kpaySales,
    bankCardSales: row.bankCardSales,
    otherSales: row.otherSales,
    creditSales: row.creditSales,
    customerCollections: row.customerCollections,
    customerCashCollections: row.customerCashCollections,
    refundsTotal: row.refundsTotal,
    discountsTotal: row.discountsTotal,
    expensesTotal: row.expensesTotal,
    supplierPaymentsTotal: row.supplierPaymentsTotal,
    openingCashTotal: row.openingCashTotal,
    expectedClosingCash: row.expectedClosingCash,
    actualClosingCash: row.actualClosingCash,
    cashVariance: row.cashVariance,
    sessionCount: row.sessionCount,
    confirmedById: row.confirmedById,
    confirmedByName: row.confirmedByName,
    confirmedAt: row.confirmedAt.toISOString(),
    notes: row.notes,
    reopenCount: row.reopenCount,
    lastReopenedAt: row.lastReopenedAt ? row.lastReopenedAt.toISOString() : null,
    lastReopenedById: row.lastReopenedById,
    lastReopenedByName: row.lastReopenedByName,
    lastReopenReason: row.lastReopenReason,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDetailDto(detail: SerializedDailyClosingDetail): DailyClosingDetailDto {
  return {
    ...toSummaryDto(detail),
    snapshot: detail.snapshot
      ? {
          metrics: {
            ...detail.snapshot.metrics,
            expensesByMethod: [...detail.snapshot.metrics.expensesByMethod],
            supplierPaymentsByMethod: [...detail.snapshot.metrics.supplierPaymentsByMethod],
            nonCashReconciliation: [...detail.snapshot.metrics.nonCashReconciliation],
          },
          cashierSummaries: detail.snapshot.cashierSummaries.map((c) => ({
            ...c,
            sessionNumbers: [...c.sessionNumbers],
          })),
          sessions: [...detail.snapshot.sessions],
        }
      : null,
    snapshots: detail.snapshots.map((s) => ({
      id: s.id,
      snapshotVersion: s.snapshotVersion,
      action: s.action,
      reason: s.reason,
      actorId: s.actorId,
      actorName: s.actorName,
      createdAt: s.createdAt.toISOString(),
    })),
  };
}

function toPreviewDto(preview: DailyClosingPreviewResult): DailyClosingPreviewDto {
  return {
    branchId: preview.branchId,
    branchCode: preview.branchCode,
    branchName: preview.branchName,
    businessDate: preview.businessDate,
    currencyCode: preview.currencyCode,
    timezone: preview.timezone,
    closingId: preview.closingId,
    closingNumber: preview.closingNumber,
    status: preview.status,
    canConfirm: preview.canConfirm,
    blockingReasons: [...preview.blockingReasons],
    warnings: [...preview.warnings],
    metrics: {
      ...preview.metrics,
      expensesByMethod: [...preview.metrics.expensesByMethod],
      supplierPaymentsByMethod: [...preview.metrics.supplierPaymentsByMethod],
      nonCashReconciliation: [...preview.metrics.nonCashReconciliation],
    },
    cashierSummaries: preview.cashierSummaries.map((c) => ({
      ...c,
      sessionNumbers: [...c.sessionNumbers],
    })),
    sessions: preview.sessions.map((s) => ({
      ...s,
      openedAt: s.openedAt.toISOString(),
      closedAt: s.closedAt ? s.closedAt.toISOString() : null,
      reviewedAt: s.reviewedAt ? s.reviewedAt.toISOString() : null,
      handoverAcknowledgedByOutgoingAt: s.handoverAcknowledgedByOutgoingAt
        ? s.handoverAcknowledgedByOutgoingAt.toISOString()
        : null,
      handoverAcknowledgedByIncomingAt: s.handoverAcknowledgedByIncomingAt
        ? s.handoverAcknowledgedByIncomingAt.toISOString()
        : null,
    })),
  };
}

@ApiTags("Daily Closings")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("daily-closings")
export class DailyClosingsController {
  constructor(private readonly service: DailyClosingsService) {}

  @Get("preview")
  @ApiOperation({
    summary:
      "Compute live daily closing report & cash reconciliation for a branch and business date",
  })
  @ApiOkResponse({ type: DailyClosingPreviewDto })
  async previewDailyClosing(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: DailyClosingPreviewQueryDto,
  ): Promise<DailyClosingPreviewDto> {
    const res = await this.service.previewDailyClosing(principal, query);
    return toPreviewDto(res);
  }

  @Get()
  @ApiOperation({ summary: "List daily closing records" })
  @ApiOkResponse({ type: PaginatedDailyClosingsResponseDto })
  async listDailyClosings(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListDailyClosingsQueryDto,
  ): Promise<PaginatedDailyClosingsResponseDto> {
    const res = await this.service.listDailyClosings(principal, query);
    return {
      data: res.data.map(toSummaryDto),
      meta: res.meta,
    };
  }

  @Get(":id")
  @ApiOperation({ summary: "Get daily closing snapshot and audit timeline by ID" })
  @ApiOkResponse({ type: DailyClosingDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getDailyClosing(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<DailyClosingDetailDto> {
    const detail = await this.service.getDailyClosing(principal, id);
    return toDetailDto(detail);
  }

  @Post("confirm")
  @RequirePermissions("cash.closing.confirm")
  @ApiOperation({
    summary: "Confirm daily closing reconciliation and lock the business date against edits",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: DailyClosingDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async confirmDailyClosing(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: ConfirmDailyClosingDto,
  ): Promise<DailyClosingDetailDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.service.confirmDailyClosing(principal, idempotencyKey, body);
    res.status(result.statusCode);
    return toDetailDto(result.data);
  }

  @Post(":id/reopen")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("cash.closing.reopen")
  @ApiOperation({
    summary: "Reopen a confirmed daily closing with mandatory reason for controlled adjustments",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiOkResponse({ type: DailyClosingDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async reopenDailyClosing(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: ReopenDailyClosingDto,
  ): Promise<DailyClosingDetailDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.service.reopenDailyClosing(principal, id, idempotencyKey, body);
    res.status(result.statusCode);
    return toDetailDto(result.data);
  }
}
