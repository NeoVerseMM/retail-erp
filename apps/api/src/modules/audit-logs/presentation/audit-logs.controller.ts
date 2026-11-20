import { Controller, Get, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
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
import { AuditLogsFacade } from "../application/audit-logs.facade.js";
import { ListAuditLogsQueryDto, PaginatedAuditLogsResponseDto } from "./audit-logs.dto.js";

@ApiTags("Audit Logs")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("audit-logs")
export class AuditLogsController {
  constructor(private readonly auditLogsFacade: AuditLogsFacade) {}

  @Get()
  @RequirePermissions("audit_logs.read")
  @ApiOperation({ summary: "List immutable tenant audit log entries" })
  @ApiOkResponse({ type: PaginatedAuditLogsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listAuditLogs(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<PaginatedAuditLogsResponseDto> {
    const result = await this.auditLogsFacade.listAuditLogs(principal, {
      entityType: query.entityType,
      entityId: query.entityId,
      action: query.action,
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
    });

    return {
      data: result.data.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      meta: result.meta,
    };
  }
}
