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
import { StockCountsService } from "../application/stock-counts.service.js";
import {
  ApproveStockCountDto,
  CancelStockCountDto,
  CreateStockCountDto,
  CycleCountCandidateDto,
  ListStockCountLinesQueryDto,
  ListStockCountsQueryDto,
  PaginatedStockCountLinesResponseDto,
  PaginatedStockCountsResponseDto,
  RecordStockCountLineDto,
  RequestStockCountRecountDto,
  StockCountLineItemDto,
  StockCountSuggestionsQueryDto,
  StockCountSummaryDto,
  SubmitStockCountDto,
} from "./stock-counts.dto.js";

@ApiTags("Inventory & Stock Counts")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("stock-counts")
export class StockCountsController {
  constructor(private readonly stockCountsService: StockCountsService) {}

  @Get("suggestions")
  @RequirePermissions("inventory.count.manage")
  @ApiOperation({
    summary:
      "Rank branch SKUs for priority cycle counting (high value, fast moving, frequent mismatch, overdue)",
  })
  @ApiOkResponse({ type: [CycleCountCandidateDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getSuggestions(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: StockCountSuggestionsQueryDto,
  ): Promise<CycleCountCandidateDto[]> {
    const ranked = await this.stockCountsService.getSuggestions(principal, query);
    return ranked.map((r) => ({
      productId: r.productId,
      sku: r.sku,
      name: r.name,
      nameSecondary: r.nameSecondary,
      categoryName: r.categoryName,
      baseUnitCode: r.baseUnitCode,
      quantityOnHand: r.quantityOnHand,
      averageCost: r.averageCost,
      stockValue: r.stockValue,
      movementCount30d: r.movementCount30d,
      mismatchCount90d: r.mismatchCount90d,
      lastCountedAt: r.lastCountedAt ? r.lastCountedAt.toISOString() : null,
      daysSinceLastCount: r.daysSinceLastCount,
      priorityScore: r.priorityScore,
      priorityReasons: [...r.priorityReasons],
    }));
  }

  @Get()
  @RequirePermissions("inventory.read")
  @ApiOperation({ summary: "List stock count sessions with blind-masking when active" })
  @ApiOkResponse({ type: PaginatedStockCountsResponseDto })
  async listStockCounts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListStockCountsQueryDto,
  ): Promise<PaginatedStockCountsResponseDto> {
    const result = await this.stockCountsService.listStockCounts(principal, query);
    return {
      data: [...result.data],
      meta: result.meta,
    };
  }

  @Post()
  @RequirePermissions("inventory.count.manage")
  @ApiOperation({ summary: "Create a FULL, CYCLE, CATEGORY, or SPOT physical stock count session" })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiCreatedResponse({ type: StockCountSummaryDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createStockCount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreateStockCountDto,
  ): Promise<StockCountSummaryDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.stockCountsService.createStockCount(principal, idempotencyKey, body);
    res.status(result.statusCode);
    return result.data;
  }

  @Get(":id")
  @RequirePermissions("inventory.read")
  @ApiOperation({ summary: "Get physical stock count session summary" })
  @ApiOkResponse({ type: StockCountSummaryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getStockCountDetail(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<StockCountSummaryDto> {
    return this.stockCountsService.getStockCountDetail(principal, id);
  }

  @Get(":id/lines")
  @RequirePermissions("inventory.read")
  @ApiOperation({
    summary: "List searchable/paginated lines and recount attempts for a stock count",
  })
  @ApiOkResponse({ type: PaginatedStockCountLinesResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async listStockCountLines(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: ListStockCountLinesQueryDto,
  ): Promise<PaginatedStockCountLinesResponseDto> {
    const result = await this.stockCountsService.listStockCountLines(principal, id, query);
    return {
      data: result.data.map((line) => ({
        ...line,
        availableUnits: [...line.availableUnits],
        entries: [...line.entries],
      })),
      meta: result.meta,
    };
  }

  @Post(":id/lines/:lineId/count")
  @HttpCode(200)
  @RequirePermissions("inventory.count")
  @ApiOperation({ summary: "Record a physical shelf count entry on a stock count line" })
  @ApiOkResponse({ type: StockCountLineItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async recordLineCount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("lineId", ParseUUIDPipe) lineId: string,
    @Body() body: RecordStockCountLineDto,
  ): Promise<StockCountLineItemDto> {
    const line = await this.stockCountsService.recordLineCount(principal, id, lineId, body);
    return {
      ...line,
      availableUnits: [...line.availableUnits],
      entries: [...line.entries],
    };
  }

  @Post(":id/submit")
  @HttpCode(200)
  @RequirePermissions("inventory.count")
  @ApiOperation({ summary: "Submit counted lines for manager variance review" })
  @ApiOkResponse({ type: StockCountSummaryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async submitStockCount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: SubmitStockCountDto,
  ): Promise<StockCountSummaryDto> {
    return this.stockCountsService.submitStockCount(principal, id, body);
  }

  @Post(":id/recount")
  @HttpCode(200)
  @RequirePermissions("inventory.count.manage")
  @ApiOperation({ summary: "Flag one or more lines for mandatory recounting" })
  @ApiOkResponse({ type: StockCountSummaryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async requestRecount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: RequestStockCountRecountDto,
  ): Promise<StockCountSummaryDto> {
    return this.stockCountsService.requestRecount(principal, id, body);
  }

  @Post(":id/approve")
  @HttpCode(200)
  @RequirePermissions("inventory.adjust.approve")
  @ApiOperation({
    summary: "Approve submitted stock count and post variance adjustments to ledger",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiOkResponse({ type: StockCountSummaryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async approveStockCount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: ApproveStockCountDto,
  ): Promise<StockCountSummaryDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.stockCountsService.approveStockCount(
      principal,
      idempotencyKey,
      id,
      body,
    );
    res.status(result.statusCode);
    return result.data;
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @RequirePermissions("inventory.count.manage")
  @ApiOperation({ summary: "Cancel an unapproved stock count session without altering stock" })
  @ApiOkResponse({ type: StockCountSummaryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async cancelStockCount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: CancelStockCountDto,
  ): Promise<StockCountSummaryDto> {
    return this.stockCountsService.cancelStockCount(principal, id, body.reason);
  }
}
