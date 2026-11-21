import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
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
import { BranchesService } from "../application/branches.service.js";
import type { BranchRecord } from "../domain/branch.repository.js";
import {
  BranchItemDto,
  CreateBranchDto,
  ListBranchesQueryDto,
  PaginatedBranchesResponseDto,
  UpdateBranchDto,
} from "./branches.dto.js";

function toBranchDto(branch: BranchRecord): BranchItemDto {
  return {
    id: branch.id,
    tenantId: branch.tenantId,
    code: branch.code,
    name: branch.name,
    nameSecondary: branch.nameSecondary,
    address: branch.address,
    phone: branch.phone,
    isDefault: branch.isDefault,
    isActive: branch.isActive,
    createdAt: branch.createdAt.toISOString(),
    updatedAt: branch.updatedAt.toISOString(),
  };
}

@ApiTags("Branches")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("branches")
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Get()
  @RequirePermissions("branches.read")
  @ApiOperation({ summary: "List shop branches within the active tenant" })
  @ApiOkResponse({ type: PaginatedBranchesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listBranches(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListBranchesQueryDto,
  ): Promise<PaginatedBranchesResponseDto> {
    const result = await this.branchesService.listBranches(principal, {
      isActive: query.isActive,
      search: query.search,
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
    });
    return {
      data: result.data.map(toBranchDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("branches.read")
  @ApiOperation({ summary: "Get branch details by ID within the active tenant" })
  @ApiOkResponse({ type: BranchItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getBranch(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BranchItemDto> {
    const branch = await this.branchesService.getBranch(principal, id);
    return toBranchDto(branch);
  }

  @Post()
  @RequirePermissions("branches.write")
  @ApiOperation({ summary: "Create a new shop branch" })
  @ApiCreatedResponse({ type: BranchItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createBranch(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateBranchDto,
  ): Promise<BranchItemDto> {
    const created = await this.branchesService.createBranch(principal, body);
    return toBranchDto(created);
  }

  @Patch(":id")
  @RequirePermissions("branches.write")
  @ApiOperation({ summary: "Update branch details or default status" })
  @ApiOkResponse({ type: BranchItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateBranch(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateBranchDto,
  ): Promise<BranchItemDto> {
    const updated = await this.branchesService.updateBranch(principal, id, body);
    return toBranchDto(updated);
  }
}
