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
  CreatePurchaseReturnDto,
  CreateReorderDraftsDto,
  CreateReorderDraftsResponseDto,
  CreateSupplierInvoiceDto,
  GoodsReceiptDto,
  ListPurchasesQueryDto,
  ListReorderSuggestionsQueryDto,
  PaginatedPurchasesResponseDto,
  PurchaseDetailDto,
  PurchaseReturnDto,
  PurchaseSummaryDto,
  ReceivePurchaseDto,
  RecordPurchasePaymentDto,
  ReorderQueueResponseDto,
  SupplierInvoiceDto,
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
    returnedAmount: row.returnedAmount,
    creditedAmount: row.creditedAmount,
    outstandingAmount: row.outstandingAmount,
    notes: row.notes,
    approvedById: row.approvedById,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDetailDto(detail: SerializedPurchaseDetail): PurchaseDetailDto {
  return {
    ...detail,
    items: detail.items.map((item) => ({ ...item })),
    goodsReceipts: detail.goodsReceipts.map((grn) => ({
      ...grn,
      items: grn.items.map((item) => ({ ...item })),
    })),
    supplierInvoices: detail.supplierInvoices.map((inv) => ({ ...inv })),
    payments: detail.payments.map((payment) => ({ ...payment })),
    returns: detail.returns.map((ret) => ({
      ...ret,
      items: ret.items.map((item) => ({ ...item })),
    })),
    threeWayMatch: { ...detail.threeWayMatch },
    approvalPolicy: { ...detail.approvalPolicy },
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

  @Get("reorder-suggestions")
  @RequirePermissions("purchases.read")
  @ApiOperation({
    summary:
      "Compute low-stock reorder suggestions grouped by branch and preferred supplier, factoring in open PO quantities",
  })
  @ApiOkResponse({ type: ReorderQueueResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getReorderSuggestions(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListReorderSuggestionsQueryDto,
  ): Promise<ReorderQueueResponseDto> {
    const queue = await this.purchasesService.getReorderSuggestions(principal, query);
    return {
      summary: { ...queue.summary },
      groups: queue.groups.map((g) => ({
        ...g,
        items: g.items.map((item) => ({ ...item })),
      })),
      unassignedItems: queue.unassignedItems.map((item) => ({ ...item })),
      coveredItems: queue.coveredItems.map((item) => ({ ...item })),
    };
  }

  @Post("reorder-suggestions/create-drafts")
  @RequirePermissions("purchases.write")
  @ApiOperation({
    summary: "Idempotently generate one or more draft purchase orders from the Reorder Queue",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: CreateReorderDraftsResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createReorderDrafts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreateReorderDraftsDto,
  ): Promise<CreateReorderDraftsResponseDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.purchasesService.createDraftPurchasesFromReorder(
      principal,
      idempotencyKey,
      body,
    );
    res.status(result.statusCode);
    return {
      createdCount: result.data.createdCount,
      createdPurchases: result.data.createdPurchases.map(toDetailDto),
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

  @Post(":id/approve")
  @HttpCode(200)
  @RequirePermissions("purchases.approve")
  @ApiOperation({ summary: "Approve a purchase order so stock receiving can proceed" })
  @ApiOkResponse({ type: PurchaseDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async approvePurchase(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PurchaseDetailDto> {
    const approved = await this.purchasesService.approvePurchase(principal, id);
    return toDetailDto(approved);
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
  @RequirePermissions("suppliers.payments.write")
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

  @Get(":id/goods-receipts")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List Goods Received Notes (GRNs) created for a purchase order" })
  @ApiOkResponse({ type: [GoodsReceiptDto] })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async listPurchaseGoodsReceipts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<GoodsReceiptDto[]> {
    const receipts = await this.purchasesService.listPurchaseGoodsReceipts(principal, id);
    return receipts.map((grn) => ({
      ...grn,
      items: grn.items.map((item) => ({ ...item })),
    }));
  }

  @Post(":id/invoices")
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Idempotently record a supplier invoice linked to a purchase order" })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiHeader({
    name: "X-Approval-Token",
    required: false,
    description: "Optional manager PIN approval token for THREE_WAY_MATCH_OVERRIDE",
  })
  @ApiCreatedResponse({ type: SupplierInvoiceDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createSupplierInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreateSupplierInvoiceDto,
  ): Promise<SupplierInvoiceDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const rawHeaderToken = req.headers["x-approval-token"];
    const headerToken = Array.isArray(rawHeaderToken) ? rawHeaderToken[0] : rawHeaderToken;
    const approvalToken = headerToken?.trim() || body.approvalToken?.trim() || undefined;
    const result = await this.purchasesService.createSupplierInvoice(
      principal,
      id,
      idempotencyKey,
      {
        ...body,
        ...(approvalToken ? { approvalToken } : {}),
      },
    );
    res.status(result.statusCode);
    return { ...result.data };
  }

  @Get(":id/returns")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List purchase returns recorded against a purchase order" })
  @ApiOkResponse({ type: [PurchaseReturnDto] })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async listPurchaseReturns(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PurchaseReturnDto[]> {
    const returns = await this.purchasesService.listPurchaseReturns(principal, id);
    return returns.map((ret) => ({
      ...ret,
      items: ret.items.map((item) => ({ ...item })),
    }));
  }

  @Post(":id/returns")
  @RequirePermissions("purchases.write")
  @ApiOperation({
    summary:
      "Idempotently create a purchase return, deduct stock via PURCHASE_RETURN movement, recalculate WAC, and credit AP",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: PurchaseReturnDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createPurchaseReturn(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreatePurchaseReturnDto,
  ): Promise<PurchaseReturnDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.purchasesService.createPurchaseReturn(
      principal,
      id,
      idempotencyKey,
      body,
    );
    res.status(result.statusCode);
    return {
      ...result.data,
      items: result.data.items.map((item) => ({ ...item })),
    };
  }
}
