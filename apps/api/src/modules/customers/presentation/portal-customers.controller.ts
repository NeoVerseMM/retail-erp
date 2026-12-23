import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { CustomerTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import {
  ApiErrorResponseDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { PortalCustomersService } from "../application/portal-customers.service.js";
import {
  PaginatedPortalInvoicesResponseDto,
  PaginatedPortalReceiptsResponseDto,
  PortalInvoiceDetailDto,
  PortalListInvoicesQueryDto,
  PortalListReceiptsQueryDto,
  PortalLoyaltyResponseDto,
  PortalPreferencesDto,
  PortalProfileResponseDto,
  PortalReceiptDetailDto,
  UpdatePortalPreferencesDto,
} from "./portal-customers.dto.js";

@ApiTags("Customer Portal")
@ApiBearerAuth()
@RequireAudience("CUSTOMER")
@Controller("portal")
export class PortalCustomersController {
  constructor(private readonly portalService: PortalCustomersService) {}

  @Get("me")
  @ApiOperation({
    summary: "Get authenticated customer portal profile, tenant info, AR balance & loyalty balance",
  })
  @ApiOkResponse({ type: PortalProfileResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getMe(
    @CurrentPrincipal() principal: CustomerTenantContext,
  ): Promise<PortalProfileResponseDto> {
    return this.portalService.getMe(principal);
  }

  @Patch("me/preferences")
  @ApiOperation({
    summary: "Update server-persisted Customer Portal theme and language preferences",
  })
  @ApiOkResponse({ type: PortalPreferencesDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async updatePreferences(
    @CurrentPrincipal() principal: CustomerTenantContext,
    @Body() body: UpdatePortalPreferencesDto,
  ): Promise<PortalPreferencesDto> {
    return this.portalService.updatePreferences(principal, body);
  }

  @Get("invoices")
  @ApiOperation({
    summary: "List authenticated customer invoices (FINALIZED/MIGRATED/VOIDED; DRAFT excluded)",
  })
  @ApiOkResponse({ type: PaginatedPortalInvoicesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listInvoices(
    @CurrentPrincipal() principal: CustomerTenantContext,
    @Query() query: PortalListInvoicesQueryDto,
  ): Promise<PaginatedPortalInvoicesResponseDto> {
    return this.portalService.listInvoices(principal, {
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      sortOrder: query.sortOrder ?? "desc",
      status: query.status,
      unpaidOnly: query.unpaidOnly,
      search: query.search,
    });
  }

  @Get("invoices/:id")
  @ApiOperation({ summary: "Get authenticated customer invoice detail" })
  @ApiOkResponse({ type: PortalInvoiceDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getInvoice(
    @CurrentPrincipal() principal: CustomerTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PortalInvoiceDetailDto> {
    return this.portalService.getInvoice(principal, id);
  }

  @Get("receipts")
  @ApiOperation({ summary: "List authenticated customer payment receipts" })
  @ApiOkResponse({ type: PaginatedPortalReceiptsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listReceipts(
    @CurrentPrincipal() principal: CustomerTenantContext,
    @Query() query: PortalListReceiptsQueryDto,
  ): Promise<PaginatedPortalReceiptsResponseDto> {
    return this.portalService.listReceipts(principal, {
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      sortOrder: query.sortOrder ?? "desc",
      search: query.search,
    });
  }

  @Get("receipts/:id")
  @ApiOperation({ summary: "Get authenticated customer payment receipt detail and allocations" })
  @ApiOkResponse({ type: PortalReceiptDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getReceipt(
    @CurrentPrincipal() principal: CustomerTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PortalReceiptDetailDto> {
    return this.portalService.getReceipt(principal, id);
  }

  @Get("loyalty")
  @ApiOperation({ summary: "Get authenticated customer loyalty point balance and ledger history" })
  @ApiOkResponse({ type: PortalLoyaltyResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getLoyalty(
    @CurrentPrincipal() principal: CustomerTenantContext,
    @Query() query: PaginationQueryDto,
  ): Promise<PortalLoyaltyResponseDto> {
    return this.portalService.getLoyalty(principal, {
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    });
  }
}
