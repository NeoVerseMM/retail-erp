import {
  Body,
  Controller,
  Delete,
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
  ApiNoContentResponse,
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
import {
  InvoicesService,
  type SerializedInvoiceDetail,
  type SerializedInvoiceSummary,
} from "../application/invoices.service.js";
import {
  CreateDraftInvoiceDto,
  CreateHistoricalInvoiceDto,
  FinalizeInvoiceDto,
  InvoiceDetailDto,
  InvoicePrintDataDto,
  InvoiceSummaryDto,
  ListInvoicesQueryDto,
  PaginatedInvoicesResponseDto,
  UpdateDraftInvoiceDto,
  VoidInvoiceDto,
} from "./invoices.dto.js";

export function toInvoiceSummaryDto(row: SerializedInvoiceSummary): InvoiceSummaryDto {
  return { ...row };
}

export function toInvoiceDetailDto(detail: SerializedInvoiceDetail): InvoiceDetailDto {
  return {
    ...detail,
    items: detail.items.map((item) => ({ ...item })),
    discounts: detail.discounts.map((d) => ({ ...d })),
    paymentAllocations: detail.paymentAllocations.map((alloc) => ({ ...alloc })),
    returns: detail.returns.map((ret) => ({ ...ret })),
  };
}

@ApiTags("Invoices")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("invoices")
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get()
  @RequirePermissions("invoices.read")
  @ApiOperation({ summary: "List invoices with outstanding AR status filters" })
  @ApiOkResponse({ type: PaginatedInvoicesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listInvoices(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListInvoicesQueryDto,
  ): Promise<PaginatedInvoicesResponseDto> {
    const result = await this.invoicesService.listInvoices(principal, query);
    return {
      data: result.data.map(toInvoiceSummaryDto),
      meta: result.meta,
    };
  }

  @Post("historical")
  @RequirePermissions("invoices.finalize")
  @ApiOperation({
    summary:
      "Idempotently migrate a historical paper invoice without deducting stock or awarding loyalty points (FR-22)",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: InvoiceDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createHistoricalInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreateHistoricalInvoiceDto,
  ): Promise<InvoiceDetailDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.invoicesService.createHistoricalInvoice(
      principal,
      idempotencyKey,
      body,
    );
    res.status(result.statusCode);
    return toInvoiceDetailDto(result.data);
  }

  @Get(":id/print-data")
  @RequirePermissions("invoices.read")
  @ApiOperation({
    summary:
      "Get thermal/A4 print payload for a finalized or migrated invoice including shop branding and print count",
  })
  @ApiOkResponse({ type: InvoicePrintDataDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async getInvoicePrintData(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<InvoicePrintDataDto> {
    return this.invoicesService.getInvoicePrintData(principal, id);
  }

  @Get(":id")
  @RequirePermissions("invoices.read")
  @ApiOperation({ summary: "Get full invoice detail with items, discounts, payments, and returns" })
  @ApiOkResponse({ type: InvoiceDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<InvoiceDetailDto> {
    const detail = await this.invoicesService.getInvoice(principal, id);
    return toInvoiceDetailDto(detail);
  }

  @Post()
  @RequirePermissions("sales.create")
  @ApiOperation({ summary: "Create a DRAFT invoice without allocating INV number or stock" })
  @ApiCreatedResponse({ type: InvoiceDetailDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createDraftInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateDraftInvoiceDto,
  ): Promise<InvoiceDetailDto> {
    const created = await this.invoicesService.createDraftInvoice(principal, body);
    return toInvoiceDetailDto(created);
  }

  @Patch(":id")
  @RequirePermissions("sales.create")
  @ApiOperation({ summary: "Update a DRAFT invoice (blocked after finalization)" })
  @ApiOkResponse({ type: InvoiceDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async updateDraftInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateDraftInvoiceDto,
  ): Promise<InvoiceDetailDto> {
    const updated = await this.invoicesService.updateDraftInvoice(principal, id, body);
    return toInvoiceDetailDto(updated);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions("sales.create")
  @ApiOperation({
    summary:
      "Discard an unfinalized DRAFT invoice (no stock or invoice sequence allocated; blocked once finalized)",
  })
  @ApiNoContentResponse({ description: "Draft invoice discarded" })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async deleteDraftInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.invoicesService.deleteDraftInvoice(principal, id);
  }

  @Post(":id/finalize")
  @RequirePermissions("invoices.finalize")
  @ApiOperation({
    summary:
      "Idempotently finalize a DRAFT invoice (assigns INV number, deducts stock, optionally settles tenders)",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiHeader({
    name: APPROVAL_TOKEN_HEADER,
    required: false,
    description: "One-time manager PIN approval token for CREDIT_LIMIT_OVERRIDE",
  })
  @ApiOkResponse({ type: InvoiceDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async finalizeInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: FinalizeInvoiceDto,
  ): Promise<InvoiceDetailDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const rawApproval = req.headers[APPROVAL_TOKEN_HEADER];
    const headerToken = Array.isArray(rawApproval) ? rawApproval[0] : rawApproval;
    const creditLimitApprovalToken =
      headerToken?.trim() || body.creditLimitApprovalToken?.trim() || undefined;
    const result = await this.invoicesService.finalizeInvoice(principal, id, idempotencyKey, {
      ...body,
      creditLimitApprovalToken,
    });
    res.status(result.statusCode);
    return toInvoiceDetailDto(result.data);
  }

  @Post(":id/void")
  @RequirePermissionOrApproval("invoices.void")
  @ApiOperation({
    summary:
      "Idempotently void an unpaid finalized invoice within the void window and restock inventory (OBD-06)",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiHeader({
    name: APPROVAL_TOKEN_HEADER,
    required: false,
    description: "One-time manager approval token if caller lacks invoices.void",
  })
  @ApiOkResponse({ type: InvoiceDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async voidInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: VoidInvoiceDto,
  ): Promise<InvoiceDetailDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const rawApproval = req.headers[APPROVAL_TOKEN_HEADER];
    const approvalToken = Array.isArray(rawApproval) ? rawApproval[0] : rawApproval;
    const result = await this.invoicesService.voidInvoice(
      principal,
      id,
      idempotencyKey,
      body.reason,
      approvalToken,
    );
    res.status(result.statusCode);
    return toInvoiceDetailDto(result.data);
  }
}
