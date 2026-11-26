import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { CashManagementService } from "../application/cash-management.service.js";
import type { PosTerminalRecord } from "../domain/cash-management.repository.js";
import {
  ListPosTerminalsQueryDto,
  PosTerminalDto,
  RegisterPosTerminalDto,
  RegisterPosTerminalResponseDto,
  RevokePosTerminalDto,
} from "./cash-management.dto.js";

function toTerminalDto(row: PosTerminalRecord): PosTerminalDto {
  return {
    id: row.id,
    branchId: row.branchId,
    branchCode: row.branchCode,
    branchName: row.branchName,
    cashDrawerId: row.cashDrawerId,
    cashDrawerCode: row.cashDrawerCode,
    cashDrawerName: row.cashDrawerName,
    name: row.name,
    isActive: row.isActive,
    registeredById: row.registeredById,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    revokedById: row.revokedById,
    lastSeenAt: row.lastSeenAt ? row.lastSeenAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@ApiTags("POS Terminals")
@ApiBearerAuth()
@RequireAudience("STAFF")
@RequirePermissions("pos.terminals.manage")
@Controller("pos/terminals")
export class PosTerminalsController {
  constructor(private readonly service: CashManagementService) {}

  @Get()
  @ApiOperation({ summary: "List registered counter POS terminals (password session required)" })
  @ApiOkResponse({ type: [PosTerminalDto] })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listTerminals(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListPosTerminalsQueryDto,
  ): Promise<PosTerminalDto[]> {
    const rows = await this.service.listTerminals(principal, query);
    return rows.map(toTerminalDto);
  }

  @Post()
  @ApiOperation({
    summary:
      "Register a counter POS terminal and issue a one-time device token (password session required)",
  })
  @ApiCreatedResponse({ type: RegisterPosTerminalResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async registerTerminal(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: RegisterPosTerminalDto,
  ): Promise<RegisterPosTerminalResponseDto> {
    const res = await this.service.registerTerminal(principal, body);
    return {
      terminal: toTerminalDto(res.terminal),
      deviceToken: res.deviceToken,
      domainCode: res.domainCode,
    };
  }

  @Post(":id/revoke")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Revoke a counter POS terminal (password session required)" })
  @ApiOkResponse({ type: PosTerminalDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async revokeTerminal(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: RevokePosTerminalDto,
  ): Promise<PosTerminalDto> {
    const revoked = await this.service.revokeTerminal(principal, id, body.reason);
    return toTerminalDto(revoked);
  }
}
