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
import { BrandsService } from "../application/brands.service.js";
import type { BrandRecord } from "../domain/brand.repository.js";
import { BrandItemDto, CreateBrandDto, ListBrandsQueryDto, UpdateBrandDto } from "./brands.dto.js";

function toBrandDto(brand: BrandRecord): BrandItemDto {
  return {
    id: brand.id,
    tenantId: brand.tenantId,
    name: brand.name,
    nameSecondary: brand.nameSecondary,
    isActive: brand.isActive,
    archivedAt: brand.archivedAt?.toISOString() ?? null,
    createdAt: brand.createdAt.toISOString(),
    updatedAt: brand.updatedAt.toISOString(),
  };
}

@ApiTags("Catalog — Brands")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("brands")
export class BrandsController {
  constructor(private readonly brandsService: BrandsService) {}

  @Get()
  @RequirePermissions("products.read")
  @ApiOperation({ summary: "List tenant product brands" })
  @ApiOkResponse({ type: [BrandItemDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listBrands(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListBrandsQueryDto,
  ): Promise<BrandItemDto[]> {
    const items = await this.brandsService.listBrands(principal, {
      includeArchived: query.includeArchived,
      search: query.search,
    });
    return items.map(toBrandDto);
  }

  @Post()
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Create a product brand" })
  @ApiCreatedResponse({ type: BrandItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createBrand(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateBrandDto,
  ): Promise<BrandItemDto> {
    const created = await this.brandsService.createBrand(principal, body);
    return toBrandDto(created);
  }

  @Patch(":id")
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Update or archive a product brand" })
  @ApiOkResponse({ type: BrandItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateBrand(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateBrandDto,
  ): Promise<BrandItemDto> {
    const updated = await this.brandsService.updateBrand(principal, id, body);
    return toBrandDto(updated);
  }
}
