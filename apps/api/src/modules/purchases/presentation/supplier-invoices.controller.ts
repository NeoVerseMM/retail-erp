import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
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
import { PurchasesService } from "../application/purchases.service.js";
import {
  ListSupplierInvoicesQueryDto,
  PaginatedSupplierInvoicesResponseDto,
  SupplierInvoiceDto,
} from "./purchases.dto.js";

@ApiTags("Procurement — Supplier Invoices (AP Bills)")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("supplier-invoices")
export class SupplierInvoicesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List supplier AP invoices" })
  @ApiOkResponse({ type: PaginatedSupplierInvoicesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listSupplierInvoices(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListSupplierInvoicesQueryDto,
  ): Promise<PaginatedSupplierInvoicesResponseDto> {
    const result = await this.purchasesService.listSupplierInvoices(principal, query);
    return {
      data: result.data.map((inv) => ({ ...inv })),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "Get supplier invoice detail" })
  @ApiOkResponse({ type: SupplierInvoiceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getSupplierInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SupplierInvoiceDto> {
    const inv = await this.purchasesService.getSupplierInvoice(principal, id);
    return { ...inv };
  }

  @Post(":id/void")
  @HttpCode(200)
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Void an unsettled supplier invoice" })
  @ApiOkResponse({ type: SupplierInvoiceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async voidSupplierInvoice(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SupplierInvoiceDto> {
    const inv = await this.purchasesService.voidSupplierInvoice(principal, id);
    return { ...inv };
  }
}
