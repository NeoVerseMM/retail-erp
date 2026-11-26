import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, Res } from "@nestjs/common";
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
  type SerializedSupplierPayment,
} from "../application/purchases.service.js";
import {
  CreateSupplierPaymentDto,
  ListSupplierPaymentsQueryDto,
  PaginatedSupplierPaymentsResponseDto,
  SupplierPaymentDto,
} from "./purchases.dto.js";

function toSupplierPaymentDto(record: SerializedSupplierPayment): SupplierPaymentDto {
  return {
    ...record,
    allocations: record.allocations.map((alloc) => ({ ...alloc })),
  };
}

@ApiTags("Procurement — Supplier Payments")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("supplier-payments")
export class SupplierPaymentsController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List multi-invoice supplier AP payments" })
  @ApiOkResponse({ type: PaginatedSupplierPaymentsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listSupplierPayments(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListSupplierPaymentsQueryDto,
  ): Promise<PaginatedSupplierPaymentsResponseDto> {
    const result = await this.purchasesService.listSupplierPayments(principal, query);
    return {
      data: result.data.map(toSupplierPaymentDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "Get multi-invoice supplier payment detail" })
  @ApiOkResponse({ type: SupplierPaymentDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getSupplierPayment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SupplierPaymentDto> {
    const payment = await this.purchasesService.getSupplierPayment(principal, id);
    return toSupplierPaymentDto(payment);
  }

  @Post()
  @RequirePermissions("suppliers.payments.write")
  @ApiOperation({
    summary:
      "Idempotently record a multi-invoice supplier AP payment (explicit or oldest-due auto-allocate)",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: SupplierPaymentDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async recordSupplierPayment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreateSupplierPaymentDto,
  ): Promise<SupplierPaymentDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.purchasesService.recordSupplierPayment(
      principal,
      idempotencyKey,
      body,
    );
    res.status(result.statusCode);
    return toSupplierPaymentDto(result.data);
  }
}
