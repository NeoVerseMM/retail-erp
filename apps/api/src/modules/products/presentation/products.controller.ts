import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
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
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { ProductsService } from "../application/products.service.js";
import type { ProductDetailRecord, ProductSummaryRecord } from "../domain/product.repository.js";
import {
  CreateProductDto,
  ListProductsQueryDto,
  LookupProductsQueryDto,
  PaginatedProductsResponseDto,
  ProductConversionItemDto,
  ProductDetailDto,
  ProductLookupResponseDto,
  ProductSummaryDto,
  ProductSupplierLinkDto,
  ReplaceProductConversionsDto,
  UpdateProductDto,
} from "./products.dto.js";

function toProductSummaryDto(product: ProductSummaryRecord): ProductSummaryDto {
  return {
    id: product.id,
    tenantId: product.tenantId,
    sku: product.sku,
    barcode: product.barcode,
    name: product.name,
    nameSecondary: product.nameSecondary,
    categoryId: product.categoryId,
    categoryName: product.categoryName,
    brandId: product.brandId,
    brandName: product.brandName,
    baseUnitId: product.baseUnitId,
    baseUnitCode: product.baseUnitCode,
    baseUnitName: product.baseUnitName,
    baseUnitAllowsDecimal: product.baseUnitAllowsDecimal,
    attachmentId: product.attachmentId,
    attachment: product.attachment ? { ...product.attachment } : null,
    defaultSellingPrice: product.defaultSellingPrice,
    averageCost: product.averageCost,
    taxRate: product.taxRate,
    isTaxExempt: product.isTaxExempt,
    reorderLevel: product.reorderLevel,
    isActive: product.isActive,
    archivedAt: product.archivedAt?.toISOString() ?? null,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    unitConversions: product.unitConversions?.map((conv) => ({ ...conv })),
  };
}

function toProductDetailDto(product: ProductDetailRecord): ProductDetailDto {
  return {
    ...toProductSummaryDto(product),
    unitConversions: product.unitConversions.map((conv) => ({ ...conv })),
    branchBalances: product.branchBalances.map((bal) => ({
      ...bal,
      updatedAt: bal.updatedAt.toISOString(),
    })),
  };
}

@ApiTags("Catalog — Products")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("products")
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @RequirePermissions("products.read")
  @ApiOperation({ summary: "List catalog products with pagination and search" })
  @ApiOkResponse({ type: PaginatedProductsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listProducts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListProductsQueryDto,
  ): Promise<PaginatedProductsResponseDto> {
    const result = await this.productsService.listProducts(principal, query);
    return {
      data: result.data.map(toProductSummaryDto),
      meta: result.meta,
    };
  }

  @Get("lookup")
  @RequirePermissions("products.read")
  @ApiOperation({
    summary: "Fast barcode or SKU lookup with search fallback and optional branch stock hydration",
  })
  @ApiOkResponse({ type: ProductLookupResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async lookupProducts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: LookupProductsQueryDto,
  ): Promise<ProductLookupResponseDto> {
    const result = await this.productsService.lookupProducts(principal, query);
    return {
      matchType: result.matchType,
      matches: result.matches.map((match) => ({
        ...toProductSummaryDto(match),
        unitConversions: match.unitConversions.map((conv) => ({ ...conv })),
        branchQuantityOnHand: match.branchQuantityOnHand,
      })),
    };
  }

  @Get(":id")
  @RequirePermissions("products.read")
  @ApiOperation({
    summary: "Get product detail including unit conversions and branch stock balances",
  })
  @ApiOkResponse({ type: ProductDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getProduct(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ProductDetailDto> {
    const product = await this.productsService.getProduct(principal, id);
    return toProductDetailDto(product);
  }

  @Post()
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Create a catalog product" })
  @ApiCreatedResponse({ type: ProductDetailDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createProduct(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateProductDto,
  ): Promise<ProductDetailDto> {
    const created = await this.productsService.createProduct(principal, body);
    return toProductDetailDto(created);
  }

  @Patch(":id")
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Update or archive a catalog product" })
  @ApiOkResponse({ type: ProductDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async updateProduct(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateProductDto,
  ): Promise<ProductDetailDto> {
    const updated = await this.productsService.updateProduct(principal, id, body);
    return toProductDetailDto(updated);
  }

  @Put(":id/unit-conversions")
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Replace secondary unit conversions for a product" })
  @ApiOkResponse({ type: [ProductConversionItemDto] })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async replaceUnitConversions(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ReplaceProductConversionsDto,
  ): Promise<ProductConversionItemDto[]> {
    const updated = await this.productsService.replaceUnitConversions(
      principal,
      id,
      body.conversions,
    );
    return updated.map((entry) => ({ ...entry }));
  }

  @Get(":id/suppliers")
  @RequirePermissions("products.read")
  @ApiOperation({ summary: "List suppliers linked to a product (M:N supplier_products)" })
  @ApiOkResponse({ type: [ProductSupplierLinkDto] })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async listProductSuppliers(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ProductSupplierLinkDto[]> {
    const links = await this.productsService.listProductSuppliers(principal, id);
    return links.map((link) => ({
      ...link,
      createdAt: link.createdAt.toISOString(),
      updatedAt: link.updatedAt.toISOString(),
    }));
  }
}
