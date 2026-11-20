import { Controller, Get } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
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
import { PermissionsService } from "../application/permissions.service.js";

export class PermissionItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "branches.read" })
  readonly code!: string;

  @ApiProperty({ example: "branches" })
  readonly module!: string;

  @ApiProperty({ example: "View shop branches" })
  readonly description!: string;
}

@ApiTags("Roles & Permissions")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("permissions")
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get()
  @RequirePermissions("roles.read")
  @ApiOperation({ summary: "List tenant RBAC permission catalog" })
  @ApiOkResponse({ type: [PermissionItemDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listPermissions(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<PermissionItemDto[]> {
    const rows = await this.permissionsService.listPermissions(principal);
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      module: row.module,
      description: row.description,
    }));
  }
}
