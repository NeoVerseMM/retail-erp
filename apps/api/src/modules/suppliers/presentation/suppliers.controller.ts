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
import { SuppliersService } from "../application/suppliers.service.js";
import type { SupplierRecord } from "../domain/supplier.repository.js";
import {
  CreateSupplierDto,
  ListSuppliersQueryDto,
  PaginatedSuppliersResponseDto,
  SupplierItemDto,
  UpdateSupplierDto,
} from "./suppliers.dto.js";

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
}
