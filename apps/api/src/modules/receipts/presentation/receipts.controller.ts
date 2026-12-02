import { Controller, Get, Param, ParseUUIDPipe, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { ReceiptsService } from "../application/receipts.service.js";
import type { ReceiptDetailRecord, ReceiptSummaryRecord } from "../domain/receipt.repository.js";
import {
  ListReceiptsQueryDto,
  PaginatedReceiptsResponseDto,
  ReceiptDetailDto,
  ReceiptSummaryDto,
} from "./receipts.dto.js";

function toSummaryDto(row: ReceiptSummaryRecord): ReceiptSummaryDto {
  return {
    ...row,
    issuedAt: row.issuedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function toDetailDto(row: ReceiptDetailRecord): ReceiptDetailDto {
  return {
    ...toSummaryDto(row),
    tenantName: row.tenantName,
    tenantNameSecondary: row.tenantNameSecondary ?? null,
    defaultCurrency: row.defaultCurrency,
    currencyScale: row.currencyScale,
    branchAddress: row.branchAddress,
    branchPhone: row.branchPhone,
    customerPhone: row.customerPhone,
    footerNote: row.footerNote,
    shopTagline: row.shopTagline ?? null,
    shopPhone: row.shopPhone ?? null,
    shopAddress: row.shopAddress ?? null,
    shopTaxId: row.shopTaxId ?? null,
    shopFacebookPage: row.shopFacebookPage ?? null,
    kbzPayPhone: row.kbzPayPhone ?? null,
    kbzPayName: row.kbzPayName ?? null,
    wavePayPhone: row.wavePayPhone ?? null,
    wavePayName: row.wavePayName ?? null,
    receiptHeaderNote: row.receiptHeaderNote ?? null,
    shopLogoUrl: row.shopLogoUrl ?? null,
    allocatedInvoices: row.allocatedInvoices.map((alloc) => ({
      invoiceId: alloc.invoiceId,
      invoiceNumber: alloc.invoiceNumber,
      allocatedAmount: alloc.allocatedAmount,
      reversedAt: alloc.reversedAt?.toISOString() ?? null,
    })),
  };
}

@ApiTags("Receipts")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("receipts")
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  @Get()
  @RequirePermissions("receipts.read")
  @ApiOperation({ summary: "List issued payment receipts" })
  @ApiOkResponse({ type: PaginatedReceiptsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listReceipts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListReceiptsQueryDto,
  ): Promise<PaginatedReceiptsResponseDto> {
    const result = await this.receiptsService.listReceipts(principal, query);
    return {
      data: result.data.map(toSummaryDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("receipts.read")
  @ApiOperation({ summary: "Get full printable receipt detail with allocated invoices" })
  @ApiOkResponse({ type: ReceiptDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getReceipt(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReceiptDetailDto> {
    const detail = await this.receiptsService.getReceipt(principal, id);
    return toDetailDto(detail);
  }
}
