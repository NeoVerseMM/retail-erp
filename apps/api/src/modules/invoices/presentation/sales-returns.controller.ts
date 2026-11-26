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
import { InvoicesService, type SerializedSalesReturn } from "../application/invoices.service.js";
import {
  CreateSalesReturnDto,
  ListSalesReturnsQueryDto,
  PaginatedSalesReturnsResponseDto,
  SalesReturnDto,
} from "./invoices.dto.js";

function toSalesReturnDto(row: SerializedSalesReturn): SalesReturnDto {
  return {
    ...row,
    items: row.items.map((item) => ({ ...item })),
  };
}

@ApiTags("Sales Returns & Credit Notes")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("sales-returns")
export class SalesReturnsController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get()
  @RequirePermissions("invoices.read")
  @ApiOperation({ summary: "List sales returns and credit notes" })
  @ApiOkResponse({ type: PaginatedSalesReturnsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listSalesReturns(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListSalesReturnsQueryDto,
  ): Promise<PaginatedSalesReturnsResponseDto> {
    const result = await this.invoicesService.listSalesReturns(principal, query);
    return {
      data: result.data.map(toSalesReturnDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("invoices.read")
  @ApiOperation({ summary: "Get sales return detail" })
  @ApiOkResponse({ type: SalesReturnDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getSalesReturn(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SalesReturnDto> {
    const row = await this.invoicesService.getSalesReturn(principal, id);
    return toSalesReturnDto(row);
  }

  @Post()
  @RequirePermissionOrApproval("invoices.void")
  @ApiOperation({
    summary:
      "Idempotently record a partial or full sales return, restock inventory, and issue cash refund or customer credit note",
  })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique request key" })
  @ApiHeader({
    name: APPROVAL_TOKEN_HEADER,
    required: false,
    description: "One-time manager approval token if caller lacks invoices.void",
  })
  @ApiCreatedResponse({ type: SalesReturnDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createSalesReturn(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: CreateSalesReturnDto,
  ): Promise<SalesReturnDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const rawApproval = req.headers[APPROVAL_TOKEN_HEADER];
    const approvalToken = Array.isArray(rawApproval) ? rawApproval[0] : rawApproval;
    const result = await this.invoicesService.createSalesReturn(
      principal,
      idempotencyKey,
      body,
      approvalToken,
    );
    res.status(result.statusCode);
    return toSalesReturnDto(result.data);
  }
}
