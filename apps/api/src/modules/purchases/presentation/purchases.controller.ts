import {
  Body,
  Controller,
  Get,
  HttpCode,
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
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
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
  PurchasesService,
  type SerializedPurchaseDetail,
} from "../application/purchases.service.js";
import type { PurchaseSummaryRecord } from "../domain/purchase.repository.js";
import {
  CreatePurchaseDto,
  ListPurchasesQueryDto,
  PaginatedPurchasesResponseDto,
  PurchaseDetailDto,
  PurchaseSummaryDto,
  ReceivePurchaseDto,
  RecordPurchasePaymentDto,
} from "./purchases.dto.js";

function toSummaryDto(row: PurchaseSummaryRecord): PurchaseSummaryDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branchCode,
    branchName: row.branchName,
    supplierId: row.supplierId,
    supplierCode: row.supplierCode,
    supplierName: row.supplierName,
    purchaseNumber: row.purchaseNumber,
    status: row.status,
    purchasedAt: row.purchasedAt.toISOString(),
    dueAt: row.dueAt?.toISOString() ?? null,
    receivedAt: row.receivedAt?.toISOString() ?? null,
    receivedById: row.receivedById,
    subtotal: row.subtotal,
    discountAmount: row.discountAmount,
    taxTotal: row.taxTotal,
    totalAmount: row.totalAmount,
    paidAmount: row.paidAmount,
    outstandingAmount: row.outstandingAmount,
    notes: row.notes,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDetailDto(detail: SerializedPurchaseDetail): PurchaseDetailDto {
  return {
    ...detail,
    items: detail.items.map((item) => ({ ...item })),
    payments: detail.payments.map((payment) => ({ ...payment })),
  };
}

@ApiTags("Procurement — Purchases & AP")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("purchases")
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List purchase orders" })
  @ApiOkResponse({ type: PaginatedPurchasesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listPurchases(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListPurchasesQueryDto,
  ): Promise<PaginatedPurchasesResponseDto> {
    const result = await this.purchasesService.listPurchases(principal, query);
    return {
      data: result.data.map(toSummaryDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "Get purchase order detail with items and payments" })
  @ApiOkResponse({ type: PurchaseDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getPurchase(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PurchaseDetailDto> {
    const detail = await this.purchasesService.getPurchase(principal, id);
    return toDetailDto(detail);
  }

  @Post()
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Create a draft purchase order" })
  @ApiCreatedResponse({ type: PurchaseDetailDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createPurchase(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreatePurchaseDto,
  ): Promise<PurchaseDetailDto> {
    const created = await this.purchasesService.createPurchase(principal, body);
    return toDetailDto(created);
  }

  @Post(":id/receive")
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Idempotently receive partial or full goods on a purchase order" })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiOkResponse({ type: PurchaseDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async receivePurchase(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: ReceivePurchaseDto,
  ): Promise<PurchaseDetailDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.purchasesService.receivePurchase(principal, id, idempotencyKey, body);
    res.status(result.statusCode);
    return toDetailDto(result.data);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Cancel an unpaid draft purchase order" })
  @ApiOkResponse({ type: PurchaseDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async cancelPurchase(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PurchaseDetailDto> {
    const cancelled = await this.purchasesService.cancelPurchase(principal, id);
    return toDetailDto(cancelled);
  }

  @Post(":id/payments")
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Idempotently record a supplier AP payment against a purchase order" })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: PurchaseDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async recordPurchasePayment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RecordPurchasePaymentDto,
  ): Promise<PurchaseDetailDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.purchasesService.recordPurchasePayment(
      principal,
      id,
      idempotencyKey,
      body,
    );
    res.status(result.statusCode);
    return toDetailDto(result.data);
  }
}
