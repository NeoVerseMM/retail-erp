import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { APPROVAL_TOKEN_HEADER } from "../../../common/presentation/guards/permission.guard.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { extractRequiredIdempotencyKey } from "../../../common/presentation/idempotency.helper.js";
import { toInvoiceDetailDto } from "../../invoices/presentation/invoices.controller.js";
import { SalesService, type SerializedSaleRecord } from "../application/sales.service.js";
import {
  CalculateSalesCartDto,
  CalculateSalesCartResponseDto,
  CheckoutSaleDto,
  CreateDraftSaleDto,
  DiscountOverrideResponseDto,
  ListOfflineSyncConflictsQueryDto,
  ListSalesQueryDto,
  OfflineSyncConflictItemDto,
  OfflineSyncSalesBatchDto,
  OfflineSyncSalesBatchResponseDto,
  PaginatedOfflineSyncConflictsResponseDto,
  PaginatedSalesResponseDto,
  RequestDiscountOverrideDto,
  ResolveOfflineSyncConflictDto,
  SaleCheckoutResponseDto,
  SaleRecordDto,
  UpdateDraftSaleDto,
} from "./sales.dto.js";

function toSaleDto(sale: SerializedSaleRecord): SaleRecordDto {
  return {
    ...sale,
    items: sale.items.map((item) => ({ ...item })),
  };
}

@ApiTags("Sales & POS")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("sales")
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post("calculate")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("sales.create")
  @ApiOperation({
    summary: "Authoritative server preview of POS cart pricing, discounts, tax, and stock",
  })
  @ApiOkResponse({ type: CalculateSalesCartResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async calculatePreview(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CalculateSalesCartDto,
  ): Promise<CalculateSalesCartResponseDto> {
    return this.salesService.calculatePreview(principal, body);
  }

  @Post("discount-overrides")
  @RequirePermissions("sales.create")
  @Throttle({ default: { limit: 30, ttl: 60_000 }, identity: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      "Issue a single-use payload-bound manager override token exceeding cashier discount cap (OBD-07)",
  })
  @ApiCreatedResponse({ type: DiscountOverrideResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async issueDiscountOverride(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: RequestDiscountOverrideDto,
  ): Promise<DiscountOverrideResponseDto> {
    const result = await this.salesService.issueDiscountOverride(principal, body);
    return {
      ...result,
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  @Post("offline-sync")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("sales.create")
  @Throttle({
    default: { limit: 20, ttl: 60_000 },
    identity: { limit: 10, ttl: 60_000 },
    tenant: { limit: 40, ttl: 60_000 },
  })
  @ApiOperation({
    summary:
      "Reconcile a batch of 1..50 offline POS sales in chronological order with per-sale idempotency and controlled oversell conflict logging (ADR-0028)",
  })
  @ApiOkResponse({ type: OfflineSyncSalesBatchResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async syncOfflineSalesBatch(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: OfflineSyncSalesBatchDto,
  ): Promise<OfflineSyncSalesBatchResponseDto> {
    const result = await this.salesService.syncOfflineSalesBatch(principal, body);
    return {
      ...result,
      results: result.results.map((entry) => ({
        ...entry,
        oversoldItems: entry.oversoldItems.map((item) => ({ ...item })),
      })),
    };
  }

  @Get("offline-conflicts")
  @RequirePermissions("inventory.read")
  @ApiOperation({
    summary: "List oversold offline POS sync conflicts for manager stock reconciliation",
  })
  @ApiOkResponse({ type: PaginatedOfflineSyncConflictsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listOfflineSyncConflicts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListOfflineSyncConflictsQueryDto,
  ): Promise<PaginatedOfflineSyncConflictsResponseDto> {
    const result = await this.salesService.listOfflineSyncConflicts(principal, query);
    return {
      data: result.data.map((row) => ({ ...row })),
      meta: result.meta,
    };
  }

  @Post("offline-conflicts/:id/resolve")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("inventory.adjust")
  @ApiOperation({
    summary: "Mark an offline POS oversell conflict resolved after stock count/adjustment review",
  })
  @ApiOkResponse({ type: OfflineSyncConflictItemDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async resolveOfflineSyncConflict(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ResolveOfflineSyncConflictDto,
  ): Promise<OfflineSyncConflictItemDto> {
    const resolved = await this.salesService.resolveOfflineSyncConflict(principal, id, body);
    return { ...resolved };
  }

  @Get()
  @RequirePermissions("sales.create")
  @ApiOperation({ summary: "List parked draft and completed POS sales" })
  @ApiOkResponse({ type: PaginatedSalesResponseDto })
  async listSales(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListSalesQueryDto,
  ): Promise<PaginatedSalesResponseDto> {
    const result = await this.salesService.listSales(principal, query);
    return {
      data: result.data.map(toSaleDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("sales.create")
  @ApiOperation({ summary: "Get POS sale detail" })
  @ApiOkResponse({ type: SaleRecordDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getSale(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SaleRecordDto> {
    const sale = await this.salesService.getSale(principal, id);
    return toSaleDto(sale);
  }

  @Post()
  @RequirePermissions("sales.create")
  @ApiOperation({ summary: "Park a DRAFT POS cart" })
  @ApiCreatedResponse({ type: SaleRecordDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createDraftSale(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateDraftSaleDto,
  ): Promise<SaleRecordDto> {
    const created = await this.salesService.createDraftSale(principal, body);
    return toSaleDto(created);
  }

  @Patch(":id")
  @RequirePermissions("sales.create")
  @ApiOperation({ summary: "Update a parked DRAFT POS cart" })
  @ApiOkResponse({ type: SaleRecordDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async updateDraftSale(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateDraftSaleDto,
  ): Promise<SaleRecordDto> {
    const updated = await this.salesService.updateDraftSale(principal, id, body);
    return toSaleDto(updated);
  }

  @Post(":id/void")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("sales.create")
  @ApiOperation({ summary: "Discard a parked DRAFT POS cart (completed sales must use invoices)" })
  @ApiOkResponse({ type: SaleRecordDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async voidDraftSale(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SaleRecordDto> {
    const voided = await this.salesService.voidDraftSale(principal, id);
    return toSaleDto(voided);
  }

  @Post("checkout")
  @RequirePermissions("sales.create")
  @ApiOperation({
    summary:
      "Idempotently execute atomic POS checkout: verify discount override, deduct stock, finalize invoice, and record split-tender payments",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiHeader({
    name: APPROVAL_TOKEN_HEADER,
    required: false,
    description: "One-time manager PIN approval token for CREDIT_LIMIT_OVERRIDE",
  })
  @ApiCreatedResponse({ type: SaleCheckoutResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async checkout(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CheckoutSaleDto,
  ): Promise<SaleCheckoutResponseDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const rawApproval = req.headers[APPROVAL_TOKEN_HEADER];
    const headerToken = Array.isArray(rawApproval) ? rawApproval[0] : rawApproval;
    const creditLimitApprovalToken =
      headerToken?.trim() || body.creditLimitApprovalToken?.trim() || undefined;
    const result = await this.salesService.checkout(principal, idempotencyKey, {
      ...body,
      creditLimitApprovalToken,
    });
    res.status(result.statusCode);
    return {
      sale: toSaleDto(result.data.sale),
      invoice: toInvoiceDetailDto(result.data.invoice),
      payments: result.data.payments.map((payment) => ({
        ...payment,
        allocations: payment.allocations.map((alloc) => ({ ...alloc })),
      })),
    };
  }
}
