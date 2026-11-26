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
  ApiForbiddenResponse,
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
  CashManagementService,
  type SerializedCashierSessionSummary,
} from "../application/cash-management.service.js";
import type { CashierSessionRecord } from "../domain/cash-management.repository.js";
import {
  CashierSessionDto,
  CashierSessionSummaryDto,
  CloseCashierSessionDto,
  ClosingCorrectionDto,
  CurrentCashierSessionResponseDto,
  ListCashierSessionsQueryDto,
  OpenCashierSessionDto,
  PaginatedCashierSessionsResponseDto,
  RecordCashMovementDto,
  ReviewCashierSessionDto,
} from "./cash-management.dto.js";

function toSessionDto(row: CashierSessionRecord): CashierSessionDto {
  return {
    id: row.id,
    branchId: row.branchId,
    branchCode: row.branchCode,
    branchName: row.branchName,
    cashDrawerId: row.cashDrawerId,
    cashDrawerCode: row.cashDrawerCode,
    cashDrawerName: row.cashDrawerName,
    posTerminalId: row.posTerminalId,
    sessionNumber: row.sessionNumber,
    businessDate: row.businessDate,
    status: row.status,
    cashierUserId: row.cashierUserId,
    cashierMembershipId: row.cashierMembershipId,
    cashierName: row.cashierName,
    openedAt: row.openedAt.toISOString(),
    openingCountId: row.openingCountId,
    openingFloat: row.openingFloat,
    handoverFromSessionId: row.handoverFromSessionId,
    handoverDifference: row.handoverDifference,
    handoverNote: row.handoverNote,
    closeReason: row.closeReason,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    closedById: row.closedById,
    closingCountId: row.closingCountId,
    expectedClosingCash: row.expectedClosingCash,
    actualClosingCash: row.actualClosingCash,
    cashVariance: row.cashVariance,
    varianceReason: row.varianceReason,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewedById: row.reviewedById,
    reviewNotes: row.reviewNotes,
    version: row.version,
  };
}

function toSummaryDto(summary: SerializedCashierSessionSummary): CashierSessionSummaryDto {
  return {
    session: toSessionDto(summary.session),
    expectedCash: summary.expectedCash,
    salesCount: summary.salesCount,
    salesTotal: summary.salesTotal,
    paymentsByMethod: summary.paymentsByMethod.map((p) => ({ ...p })),
    movements: summary.movements.map((m) => ({
      id: m.id,
      movementType: m.movementType,
      direction: m.direction,
      amount: m.amount,
      sourceType: m.sourceType,
      sourceId: m.sourceId,
      reason: m.reason,
      actorId: m.actorId,
      approvedById: m.approvedById,
      occurredAt: m.occurredAt.toISOString(),
    })),
    counts: summary.counts.map((c) => ({
      id: c.id,
      countType: c.countType,
      currencyCode: c.currencyCode,
      totalAmount: c.totalAmount,
      countedById: c.countedById,
      countedAt: c.countedAt.toISOString(),
      notes: c.notes,
      lines: c.lines.map((l) => ({ ...l })),
    })),
  };
}

@ApiTags("Cashier Sessions")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("cashier-sessions")
export class CashierSessionsController {
  constructor(private readonly service: CashManagementService) {}

  @Get("current")
  @ApiOperation({
    summary:
      "Get the current staff user's OPEN cashier session and any blind pending handover on the drawer",
  })
  @ApiOkResponse({ type: CurrentCashierSessionResponseDto })
  async getCurrentSession(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query("branchId") branchId?: string,
    @Query("cashDrawerId") cashDrawerId?: string,
  ): Promise<CurrentCashierSessionResponseDto> {
    const res = await this.service.getCurrentSession(principal, branchId, cashDrawerId);
    return {
      session: res.session ? toSessionDto(res.session) : null,
      pendingHandover: res.pendingHandover
        ? {
            sessionId: res.pendingHandover.sessionId,
            sessionNumber: res.pendingHandover.sessionNumber,
            cashDrawerId: res.pendingHandover.cashDrawerId,
            cashDrawerCode: res.pendingHandover.cashDrawerCode,
            cashDrawerName: res.pendingHandover.cashDrawerName,
            cashierName: res.pendingHandover.cashierName,
            closedAt: res.pendingHandover.closedAt.toISOString(),
          }
        : null,
    };
  }

  @Get()
  @ApiOperation({ summary: "List cashier sessions (own sessions unless cash.session.view_all)" })
  @ApiOkResponse({ type: PaginatedCashierSessionsResponseDto })
  async listSessions(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListCashierSessionsQueryDto,
  ): Promise<PaginatedCashierSessionsResponseDto> {
    const res = await this.service.listSessions(principal, query);
    return {
      data: res.data.map(toSessionDto),
      meta: res.meta,
    };
  }

  @Post("open")
  @RequirePermissions("cash.session.operate")
  @ApiOperation({ summary: "Open a cashier session with denomination count and optional handover" })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: CashierSessionDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async openSession(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: OpenCashierSessionDto,
  ): Promise<CashierSessionDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.service.openSession(principal, idempotencyKey, body);
    res.status(result.statusCode);
    return toSessionDto(result.data);
  }

  @Get(":id/summary")
  @ApiOperation({
    summary:
      "Get cashier session summary: opening float, cash movements, expected cash, and non-cash methods",
  })
  @ApiOkResponse({ type: CashierSessionSummaryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getSessionSummary(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<CashierSessionSummaryDto> {
    const summary = await this.service.getSessionSummary(principal, id);
    return toSummaryDto(summary);
  }

  @Post(":id/cash-movements")
  @RequirePermissions("cash.session.operate")
  @ApiOperation({ summary: "Record a CASH_DROP or OTHER_CASH_IN movement in an open session" })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: CashierSessionSummaryDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async recordCashMovement(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RecordCashMovementDto,
  ): Promise<CashierSessionSummaryDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.service.recordManualCashMovement(principal, id, idempotencyKey, body);
    res.status(result.statusCode);
    return toSummaryDto(result.data);
  }

  @Post(":id/close")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Close a cashier session with closing denomination count and variance reason",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiOkResponse({ type: CashierSessionDto })
  async closeSession(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CloseCashierSessionDto,
  ): Promise<CashierSessionDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.service.closeSession(principal, id, idempotencyKey, body);
    res.status(result.statusCode);
    return toSessionDto(result.data);
  }

  @Post(":id/review")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("cash.session.review")
  @ApiOperation({ summary: "Manager review and approval of a closed cashier session" })
  @ApiOkResponse({ type: CashierSessionDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async reviewSession(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ReviewCashierSessionDto,
  ): Promise<CashierSessionDto> {
    const reviewed = await this.service.reviewSession(principal, id, body.notes);
    return toSessionDto(reviewed);
  }

  @Post(":id/closing-corrections")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("cash.session.review")
  @ApiOperation({
    summary: "Record a controlled closing count correction on an unconfirmed closed session",
  })
  @ApiOkResponse({ type: CashierSessionDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async applyClosingCorrection(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ClosingCorrectionDto,
  ): Promise<CashierSessionDto> {
    const corrected = await this.service.applyClosingCorrection(principal, id, body);
    return toSessionDto(corrected);
  }
}
