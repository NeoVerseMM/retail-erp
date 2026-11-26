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
import { InventoryService, serializeAdjustment } from "../application/inventory.service.js";
import {
  CreateStockAdjustmentDto,
  ListInventoryMovementsQueryDto,
  ListInventoryQueryDto,
  ListStockAdjustmentsQueryDto,
  PaginatedInventoryMovementsResponseDto,
  PaginatedInventoryResponseDto,
  PaginatedStockAdjustmentsResponseDto,
  RejectStockAdjustmentDto,
  StockAdjustmentItemDto,
} from "./inventory.dto.js";

@ApiTags("Inventory & Stock Control")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get("inventory")
  @RequirePermissions("inventory.read")
  @ApiOperation({ summary: "List branch stock balances with low-stock filter" })
  @ApiOkResponse({ type: PaginatedInventoryResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listInventory(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListInventoryQueryDto,
  ): Promise<PaginatedInventoryResponseDto> {
    const result = await this.inventoryService.listInventory(principal, query);
    return {
      data: result.data.map((row) => ({
        ...row,
        updatedAt: row.updatedAt.toISOString(),
      })),
      meta: result.meta,
    };
  }

  @Get("inventory/movements")
  @RequirePermissions("inventory.read")
  @ApiOperation({ summary: "List immutable stock movement ledger entries" })
  @ApiOkResponse({ type: PaginatedInventoryMovementsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listMovements(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListInventoryMovementsQueryDto,
  ): Promise<PaginatedInventoryMovementsResponseDto> {
    const result = await this.inventoryService.listMovements(principal, query);
    return {
      data: result.data.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
      meta: result.meta,
    };
  }

  @Get("stock-adjustments")
  @RequirePermissions("inventory.read")
  @ApiOperation({ summary: "List stock adjustments and opening balances" })
  @ApiOkResponse({ type: PaginatedStockAdjustmentsResponseDto })
  async listStockAdjustments(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListStockAdjustmentsQueryDto,
  ): Promise<PaginatedStockAdjustmentsResponseDto> {
    const result = await this.inventoryService.listStockAdjustments(principal, query);
    return {
      data: result.data.map(serializeAdjustment),
      meta: result.meta,
    };
  }

  @Post("stock-adjustments")
  @RequirePermissions("inventory.adjust")
  @ApiOperation({
    summary:
      "Create an idempotent stock adjustment (immediately approved for managers, or queued PENDING_APPROVAL)",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: StockAdjustmentItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createStockAdjustment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreateStockAdjustmentDto,
  ): Promise<StockAdjustmentItemDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.inventoryService.createStockAdjustment(
      principal,
      idempotencyKey,
      body,
    );
    res.status(result.statusCode);
    return result.data;
  }

  @Post("stock-adjustments/:id/approve")
  @HttpCode(200)
  @RequirePermissions("inventory.adjust.approve")
  @ApiOperation({ summary: "Approve a pending stock adjustment and post stock movement" })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiOkResponse({ type: StockAdjustmentItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async approveStockAdjustment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StockAdjustmentItemDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.inventoryService.approveStockAdjustment(
      principal,
      idempotencyKey,
      id,
    );
    res.status(result.statusCode);
    return result.data;
  }

  @Post("stock-adjustments/:id/reject")
  @HttpCode(200)
  @RequirePermissions("inventory.adjust.approve")
  @ApiOperation({ summary: "Reject a pending stock adjustment with a mandatory reason" })
  @ApiOkResponse({ type: StockAdjustmentItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async rejectStockAdjustment(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: RejectStockAdjustmentDto,
  ): Promise<StockAdjustmentItemDto> {
    return this.inventoryService.rejectStockAdjustment(principal, id, body.reason);
  }
}
