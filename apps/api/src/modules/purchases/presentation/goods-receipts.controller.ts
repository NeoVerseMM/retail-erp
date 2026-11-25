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
import { PurchasesService } from "../application/purchases.service.js";
import {
  GoodsReceiptDto,
  ListGoodsReceiptsQueryDto,
  PaginatedGoodsReceiptsResponseDto,
} from "./purchases.dto.js";

@ApiTags("Procurement — Goods Receipts (GRN)")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("goods-receipts")
export class GoodsReceiptsController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List normalized Goods Received Notes (GRNs)" })
  @ApiOkResponse({ type: PaginatedGoodsReceiptsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listGoodsReceipts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListGoodsReceiptsQueryDto,
  ): Promise<PaginatedGoodsReceiptsResponseDto> {
    const result = await this.purchasesService.listGoodsReceipts(principal, query);
    return {
      data: result.data.map((grn) => ({
        ...grn,
        items: grn.items.map((item) => ({ ...item })),
      })),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "Get Goods Received Note (GRN) detail with received items" })
  @ApiOkResponse({ type: GoodsReceiptDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getGoodsReceipt(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<GoodsReceiptDto> {
    const grn = await this.purchasesService.getGoodsReceipt(principal, id);
    return {
      ...grn,
      items: grn.items.map((item) => ({ ...item })),
    };
  }
}
