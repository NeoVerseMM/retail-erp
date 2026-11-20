import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { SettingsService } from "../application/settings.service.js";
import type { NumberSequenceRecord } from "../domain/setting.repository.js";
import { NumberSequenceDto, UpdateNumberSequenceDto } from "./settings.dto.js";

function serializeSequence(seq: NumberSequenceRecord): NumberSequenceDto {
  return {
    id: seq.id,
    branchId: seq.branchId,
    entityType: seq.entityType,
    prefix: seq.prefix,
    nextValue: seq.nextValue,
    resetPeriod: seq.resetPeriod,
    currentPeriodKey: seq.currentPeriodKey,
    updatedAt: seq.updatedAt.toISOString(),
  };
}

@ApiTags("Tenant Settings")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("number-sequences")
export class NumberSequencesController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequirePermissions("settings.read")
  @ApiOperation({ summary: "List tenant document number sequences and reset policies" })
  @ApiOkResponse({ type: [NumberSequenceDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listSequences(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<NumberSequenceDto[]> {
    const rows = await this.settingsService.listNumberSequences(principal);
    return rows.map(serializeSequence);
  }

  @Patch(":id")
  @RequirePermissions("settings.write")
  @ApiOperation({ summary: "Update document sequence prefix, reset period, or minimum next value" })
  @ApiOkResponse({ type: NumberSequenceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async updateSequence(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateNumberSequenceDto,
  ): Promise<NumberSequenceDto> {
    const updated = await this.settingsService.updateNumberSequence(principal, id, dto);
    return serializeSequence(updated);
  }
}
