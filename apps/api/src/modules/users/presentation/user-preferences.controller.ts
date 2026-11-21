import { Body, Controller, Get, Patch } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { AuthenticatedPrincipal } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { UsersService } from "../application/users.service.js";
import type { UserPreferencesRecord } from "../domain/users.repository.js";
import { UpdateUserPreferencesDto, UserPreferencesDto } from "./users.dto.js";

function toUserPreferencesDto(record: UserPreferencesRecord): UserPreferencesDto {
  return {
    navigationLayout: record.navigationLayout,
    themeMode: record.themeMode,
    locale: record.locale,
    tableDensity: record.tableDensity,
    defaultWorkspaceMode: record.defaultWorkspaceMode,
    sidebarCollapsed: record.sidebarCollapsed,
    updatedAt: record.updatedAt.toISOString(),
  };
}

@ApiTags("User Preferences")
@ApiBearerAuth()
@RequireAudience("STAFF", "PRE_TENANT_STAFF", "PLATFORM")
@Controller("users/me/preferences")
export class UserPreferencesController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: "Get server-persisted UI, theme, language, and workspace preferences" })
  @ApiOkResponse({ type: UserPreferencesDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getPreferences(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<UserPreferencesDto> {
    const prefs = await this.usersService.getMyPreferences(principal.actorId);
    return toUserPreferencesDto(prefs);
  }

  @Patch()
  @ApiOperation({
    summary: "Update server-persisted UI, theme, language, and workspace preferences",
  })
  @ApiOkResponse({ type: UserPreferencesDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async updatePreferences(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() body: UpdateUserPreferencesDto,
  ): Promise<UserPreferencesDto> {
    const prefs = await this.usersService.updateMyPreferences(principal.actorId, body);
    return toUserPreferencesDto(prefs);
  }
}
