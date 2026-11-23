import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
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
import { RolesService } from "../application/roles.service.js";
import type { RoleRecord } from "../domain/role.repository.js";
import { CreateRoleDto, RoleItemDto, UpdateRoleDto } from "./roles.dto.js";

function toRoleDto(role: RoleRecord): RoleItemDto {
  return {
    id: role.id,
    tenantId: role.tenantId,
    name: role.name,
    description: role.description,
    maxDiscountPercent: role.maxDiscountPercent,
    isSystem: role.isSystem,
    permissionCodes: [...role.permissionCodes],
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  };
}

@ApiTags("Roles & Permissions")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("roles")
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions("roles.read")
  @ApiOperation({ summary: "List tenant roles with discount ceilings and permissions" })
  @ApiOkResponse({ type: [RoleItemDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listRoles(@CurrentPrincipal() principal: StaffTenantContext): Promise<RoleItemDto[]> {
    const roles = await this.rolesService.listRoles(principal);
    return roles.map(toRoleDto);
  }

  @Post()
  @RequirePermissions("roles.write")
  @ApiOperation({ summary: "Create a custom tenant role" })
  @ApiCreatedResponse({ type: RoleItemDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createRole(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateRoleDto,
  ): Promise<RoleItemDto> {
    const created = await this.rolesService.createRole(principal, body);
    return toRoleDto(created);
  }

  @Patch(":id")
  @RequirePermissions("roles.write")
  @ApiOperation({ summary: "Update role metadata, discount ceiling, or permissions" })
  @ApiOkResponse({ type: RoleItemDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateRole(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateRoleDto,
  ): Promise<RoleItemDto> {
    const updated = await this.rolesService.updateRole(principal, id, body);
    return toRoleDto(updated);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions("roles.write")
  @ApiOperation({ summary: "Delete an unused custom tenant role" })
  @ApiNoContentResponse({ description: "Custom role deleted" })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async deleteRole(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.rolesService.deleteRole(principal, id);
  }
}
