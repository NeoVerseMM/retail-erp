import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { SuppliersService } from "../application/suppliers.service.js";
import type { SupplierProductRecord, SupplierRecord } from "../domain/supplier.repository.js";
import {
  CreateSupplierDto,
  ListSuppliersQueryDto,
  PaginatedSuppliersResponseDto,
  SupplierItemDto,
  SupplierProductItemDto,
  SupplierStatementQueryDto,
  SupplierStatementResponseDto,
  UpdateSupplierDto,
  UpdateSupplierProductDto,
  UpsertSupplierProductDto,
} from "./suppliers.dto.js";

function toSupplierProductDto(record: SupplierProductRecord): SupplierProductItemDto {
  return {
    ...record,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toSupplierDto(supplier: SupplierRecord): SupplierItemDto {
  return {
    id: supplier.id,
    tenantId: supplier.tenantId,
    code: supplier.code,
    name: supplier.name,
    nameSecondary: supplier.nameSecondary,
    phone: supplier.phone,
    email: supplier.email,
    address: supplier.address,
    paymentTermsDays: supplier.paymentTermsDays,
    outstandingApBalance: supplier.outstandingApBalance,
    isActive: supplier.isActive,
    archivedAt: supplier.archivedAt?.toISOString() ?? null,
    createdAt: supplier.createdAt.toISOString(),
    updatedAt: supplier.updatedAt.toISOString(),
  };
}

@ApiTags("Procurement — Suppliers")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("suppliers")
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List suppliers with computed accounts payable balances" })
  @ApiOkResponse({ type: PaginatedSuppliersResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listSuppliers(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListSuppliersQueryDto,
  ): Promise<PaginatedSuppliersResponseDto> {
    const result = await this.suppliersService.listSuppliers(principal, query);
    return {
      data: result.data.map(toSupplierDto),
      meta: result.meta,
    };
  }

  @Get(":id/statement")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "Get chronological supplier AP account statement with running balance" })
  @ApiOkResponse({ type: SupplierStatementResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getSupplierStatement(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: SupplierStatementQueryDto,
  ): Promise<SupplierStatementResponseDto> {
    const statement = await this.suppliersService.getSupplierStatement(principal, id, query);
    return {
      ...statement,
      entries: statement.entries.map((entry) => ({ ...entry })),
    };
  }

  @Get(":id")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "Get supplier detail with AP balance" })
  @ApiOkResponse({ type: SupplierItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getSupplier(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SupplierItemDto> {
    const supplier = await this.suppliersService.getSupplier(principal, id);
    return toSupplierDto(supplier);
  }

  @Post()
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Create a supplier" })
  @ApiCreatedResponse({ type: SupplierItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createSupplier(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateSupplierDto,
  ): Promise<SupplierItemDto> {
    const created = await this.suppliersService.createSupplier(principal, body);
    return toSupplierDto(created);
  }

  @Patch(":id")
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Update or archive a supplier" })
  @ApiOkResponse({ type: SupplierItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateSupplier(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateSupplierDto,
  ): Promise<SupplierItemDto> {
    const updated = await this.suppliersService.updateSupplier(principal, id, body);
    return toSupplierDto(updated);
  }

  @Get(":id/products")
  @RequirePermissions("purchases.read")
  @ApiOperation({ summary: "List products linked to a supplier (M:N supplier_products)" })
  @ApiOkResponse({ type: [SupplierProductItemDto] })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async listSupplierProducts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SupplierProductItemDto[]> {
    const items = await this.suppliersService.listSupplierProducts(principal, id);
    return items.map(toSupplierProductDto);
  }

  @Post(":id/products")
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Link or update a product supplied by this supplier" })
  @ApiCreatedResponse({ type: SupplierProductItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async upsertSupplierProduct(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpsertSupplierProductDto,
  ): Promise<SupplierProductItemDto> {
    const saved = await this.suppliersService.upsertSupplierProduct(principal, id, body);
    return toSupplierProductDto(saved);
  }

  @Patch(":id/products/:productId")
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Update supplier-product pricing, code, lead time, or preferred flag" })
  @ApiOkResponse({ type: SupplierProductItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateSupplierProduct(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("productId", ParseUUIDPipe) productId: string,
    @Body() body: UpdateSupplierProductDto,
  ): Promise<SupplierProductItemDto> {
    const updated = await this.suppliersService.updateSupplierProduct(
      principal,
      id,
      productId,
      body,
    );
    return toSupplierProductDto(updated);
  }

  @Delete(":id/products/:productId")
  @HttpCode(204)
  @RequirePermissions("purchases.write")
  @ApiOperation({ summary: "Unlink a product from this supplier" })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async deleteSupplierProduct(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("productId", ParseUUIDPipe) productId: string,
  ): Promise<void> {
    await this.suppliersService.deleteSupplierProduct(principal, id, productId);
  }
}
