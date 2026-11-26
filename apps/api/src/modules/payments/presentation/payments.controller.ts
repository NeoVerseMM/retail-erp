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
  RequirePermissionOrApproval,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { APPROVAL_TOKEN_HEADER } from "../../../common/presentation/guards/permission.guard.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { extractRequiredIdempotencyKey } from "../../../common/presentation/idempotency.helper.js";
import { PaymentsService, type SerializedPaymentRecord } from "../application/payments.service.js";
import {
  AllocatePaymentDto,
  CreatePaymentDto,
  ListPaymentsQueryDto,
  PaginatedPaymentsResponseDto,
  PaymentItemDto,
  ReversePaymentDto,
} from "./payments.dto.js";

function toPaymentDto(payment: SerializedPaymentRecord): PaymentItemDto {
  return {
    ...payment,
    allocations: payment.allocations.map((alloc) => ({ ...alloc })),
  };
}

@ApiTags("Payments & Allocations")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("payments")
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @RequirePermissions("receipts.read")
  @ApiOperation({ summary: "List customer payments and invoice allocations" })
  @ApiOkResponse({ type: PaginatedPaymentsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listPayments(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListPaymentsQueryDto,
  ): Promise<PaginatedPaymentsResponseDto> {
    const result = await this.paymentsService.listPayments(principal, query);
    return {
      data: result.data.map(toPaymentDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("receipts.read")
  @ApiOperation({ summary: "Get payment detail and allocated invoices" })
  @ApiOkResponse({ type: PaymentItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getPayment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PaymentItemDto> {
    const payment = await this.paymentsService.getPayment(principal, id);
    return toPaymentDto(payment);
  }

  @Post()
  @RequirePermissions("payments.write")
  @ApiOperation({
    summary: "Idempotently record a customer payment, N:M invoice allocations, and receipt",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: PaymentItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async recordPayment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreatePaymentDto,
  ): Promise<PaymentItemDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.paymentsService.recordPayment(principal, idempotencyKey, body);
    res.status(result.statusCode);
    return toPaymentDto(result.data);
  }

  @Post(":id/allocate")
  @RequirePermissions("payments.write")
  @ApiOperation({
    summary: "Idempotently allocate unallocated payment credit across open invoices",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiOkResponse({ type: PaymentItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async allocatePayment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: AllocatePaymentDto,
  ): Promise<PaymentItemDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.paymentsService.allocatePayment(
      principal,
      id,
      idempotencyKey,
      body.allocations,
    );
    res.status(result.statusCode);
    return toPaymentDto(result.data);
  }

  @Post(":id/reverse")
  @RequirePermissionOrApproval("payments.reverse")
  @ApiOperation({
    summary: "Idempotently reverse a posted customer payment and restore invoice balances",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiHeader({
    name: APPROVAL_TOKEN_HEADER,
    required: false,
    description: "One-time manager approval token if caller lacks payments.reverse",
  })
  @ApiOkResponse({ type: PaymentItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async reversePayment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: ReversePaymentDto,
  ): Promise<PaymentItemDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const rawApproval = req.headers[APPROVAL_TOKEN_HEADER];
    const approvalToken = Array.isArray(rawApproval) ? rawApproval[0] : rawApproval;
    const result = await this.paymentsService.reversePayment(
      principal,
      id,
      idempotencyKey,
      body.reason,
      approvalToken,
    );
    res.status(result.statusCode);
    return toPaymentDto(result.data);
  }
}
