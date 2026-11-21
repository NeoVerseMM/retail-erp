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
import { CategoriesService } from "../application/categories.service.js";
import type { CategoryRecord } from "../domain/category.repository.js";
import {
  CategoryItemDto,
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from "./categories.dto.js";

function toCategoryDto(category: CategoryRecord): CategoryItemDto {
  return {
    id: category.id,
    tenantId: category.tenantId,
    parentId: category.parentId,
    name: category.name,
    nameSecondary: category.nameSecondary,
    isActive: category.isActive,
    archivedAt: category.archivedAt?.toISOString() ?? null,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

@ApiTags("Catalog — Categories")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("categories")
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @RequirePermissions("products.read")
  @ApiOperation({ summary: "List tenant product categories" })
  @ApiOkResponse({ type: [CategoryItemDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listCategories(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListCategoriesQueryDto,
  ): Promise<CategoryItemDto[]> {
    const items = await this.categoriesService.listCategories(principal, {
      includeArchived: query.includeArchived,
      search: query.search,
    });
    return items.map(toCategoryDto);
  }

  @Post()
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Create a product category" })
  @ApiCreatedResponse({ type: CategoryItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createCategory(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateCategoryDto,
  ): Promise<CategoryItemDto> {
    const created = await this.categoriesService.createCategory(principal, body);
    return toCategoryDto(created);
  }

  @Patch(":id")
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Update or archive a product category" })
  @ApiOkResponse({ type: CategoryItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateCategory(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateCategoryDto,
  ): Promise<CategoryItemDto> {
    const updated = await this.categoriesService.updateCategory(principal, id, body);
    return toCategoryDto(updated);
  }
}
