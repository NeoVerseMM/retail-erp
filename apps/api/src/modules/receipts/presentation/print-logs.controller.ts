import { Body, Controller, Get, Post, Query, Req } from "@nestjs/common";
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
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { APPROVAL_TOKEN_HEADER } from "../../../common/presentation/guards/permission.guard.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { PrintLogsService } from "../application/print-logs.service.js";
import {
  CreatePrintLogDto,
  ListPrintLogsQueryDto,
  PrintLogItemDto,
  PrintLogListResponseDto,
} from "./print-logs.dto.js";

@ApiTags("Receipts — Print Logs")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("print-logs")
export class PrintLogsController {
  constructor(private readonly printLogsService: PrintLogsService) {}

  @Get()
  @RequirePermissions("receipts.read")
  @ApiOperation({ summary: "List print/reprint audit trail for a printable document" })
  @ApiOkResponse({ type: PrintLogListResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listPrintLogs(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListPrintLogsQueryDto,
  ): Promise<PrintLogListResponseDto> {
    const result = await this.printLogsService.listPrintLogs(principal, query);
    return {
      printCount: result.printCount,
      logs: result.logs.map((entry) => ({ ...entry })),
    };
  }

  @Post()
  @RequirePermissions("receipts.read")
  @ApiOperation({
    summary:
      "Log a document print or authorized reprint (requires receipts.reprint or RECEIPT_REPRINT PIN approval token on reprints)",
  })
  @ApiHeader({
    name: APPROVAL_TOKEN_HEADER,
    required: false,
    description: "One-time manager PIN approval token for RECEIPT_REPRINT",
  })
  @ApiCreatedResponse({ type: PrintLogItemDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async recordPrintLog(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Body() body: CreatePrintLogDto,
  ): Promise<PrintLogItemDto> {
    const rawApproval = req.headers[APPROVAL_TOKEN_HEADER];
    const headerToken = Array.isArray(rawApproval) ? rawApproval[0] : rawApproval;
    return this.printLogsService.recordPrintLog(principal, {
      branchId: body.branchId,
      documentType: body.documentType,
      documentId: body.documentId,
      paperWidthMm: body.paperWidthMm,
      reason: body.reason,
      approvalToken: headerToken?.trim() || body.approvalToken?.trim() || undefined,
    });
  }
}
