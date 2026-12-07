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
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import { CustomersService } from "../application/customers.service.js";
import type {
  CustomerCreditRecord,
  CustomerPortalAccountSummary,
  CustomerRecord,
} from "../domain/customer.repository.js";
import {
  CreateCustomerDto,
  CustomerCreditItemDto,
  CustomerItemDto,
  CustomerPortalAccountDto,
  CustomerStatementQueryDto,
  CustomerStatementResponseDto,
  ListCustomersQueryDto,
  PaginatedCustomersResponseDto,
  ProvisionCustomerPortalDto,
  UpdateCustomerDto,
  UpdateCustomerPortalDto,
} from "./customers.dto.js";

function toPortalAccountDto(account: CustomerPortalAccountSummary): CustomerPortalAccountDto {
  return {
    id: account.id,
    phone: account.phone,
    email: account.email,
    isActive: account.isActive,
    isLocked: account.isLocked,
    lockedUntil: account.lockedUntil?.toISOString() ?? null,
    lastLoginAt: account.lastLoginAt?.toISOString() ?? null,
  };
}

function toCustomerDto(customer: CustomerRecord): CustomerItemDto {
  return {
    id: customer.id,
    tenantId: customer.tenantId,
    code: customer.code,
    name: customer.name,
    nameSecondary: customer.nameSecondary,
    phone: customer.phone,
    email: customer.email,
    address: customer.address,
    creditLimit: customer.creditLimit,
    creditDays: customer.creditDays,
    isWalkIn: customer.isWalkIn,
    isActive: customer.isActive,
    archivedAt: customer.archivedAt?.toISOString() ?? null,
    outstandingArBalance: customer.outstandingArBalance,
    availableCreditBalance: customer.availableCreditBalance,
    portalAccount: customer.portalAccount ? toPortalAccountDto(customer.portalAccount) : null,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
  };
}

function toCreditDto(credit: CustomerCreditRecord): CustomerCreditItemDto {
  return {
    id: credit.id,
    tenantId: credit.tenantId,
    customerId: credit.customerId,
    sourceType: credit.sourceType,
    sourceId: credit.sourceId,
    originalAmount: credit.originalAmount,
    remainingAmount: credit.remainingAmount,
    createdAt: credit.createdAt.toISOString(),
    updatedAt: credit.updatedAt.toISOString(),
  };
}

@ApiTags("Customers & AR")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("customers")
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermissions("customers.read")
  @ApiOperation({ summary: "List customers with AR balances, credits, and portal access status" })
  @ApiOkResponse({ type: PaginatedCustomersResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listCustomers(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListCustomersQueryDto,
  ): Promise<PaginatedCustomersResponseDto> {
    const result = await this.customersService.listCustomers(principal, query);
    return {
      data: result.data.map(toCustomerDto),
      meta: result.meta,
    };
  }

  @Get(":id")
  @RequirePermissions("customers.read")
  @ApiOperation({ summary: "Get customer detail with AR balance, credits, and portal status" })
  @ApiOkResponse({ type: CustomerItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getCustomer(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<CustomerItemDto> {
    const customer = await this.customersService.getCustomer(principal, id);
    return toCustomerDto(customer);
  }

  @Post()
  @RequirePermissions("customers.write")
  @ApiOperation({ summary: "Create a customer" })
  @ApiCreatedResponse({ type: CustomerItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createCustomer(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateCustomerDto,
  ): Promise<CustomerItemDto> {
    const created = await this.customersService.createCustomer(principal, body);
    return toCustomerDto(created);
  }

  @Patch(":id")
  @RequirePermissions("customers.write")
  @ApiOperation({ summary: "Update or archive a customer" })
  @ApiOkResponse({ type: CustomerItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async updateCustomer(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateCustomerDto,
  ): Promise<CustomerItemDto> {
    const updated = await this.customersService.updateCustomer(principal, id, body);
    return toCustomerDto(updated);
  }

  @Post(":id/portal-access")
  @RequirePermissions("customers.write")
  @Throttle({ default: { limit: 30, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary: "Provision Mobile Customer Portal credentials (Phone + Passcode, OBD-05)",
  })
  @ApiCreatedResponse({ type: CustomerPortalAccountDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async provisionPortalAccess(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ProvisionCustomerPortalDto,
  ): Promise<CustomerPortalAccountDto> {
    const account = await this.customersService.provisionPortalAccess(principal, id, body);
    return toPortalAccountDto(account);
  }

  @Patch(":id/portal-access")
  @RequirePermissions("customers.write")
  @Throttle({ default: { limit: 30, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary: "Update Mobile Customer Portal phone, passcode, or activation state",
  })
  @ApiOkResponse({ type: CustomerPortalAccountDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async updatePortalAccess(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateCustomerPortalDto,
  ): Promise<CustomerPortalAccountDto> {
    const account = await this.customersService.updatePortalAccess(principal, id, body);
    return toPortalAccountDto(account);
  }

  @Delete(":id/portal-access")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions("customers.write")
  @ApiOperation({ summary: "Revoke and remove Mobile Customer Portal credentials" })
  @ApiNoContentResponse({ description: "Customer portal access removed" })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async revokePortalAccess(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.customersService.revokePortalAccess(principal, id);
  }

  @Get(":id/credits")
  @RequirePermissions("customers.read")
  @ApiOperation({ summary: "List customer credit notes and overpayment credits" })
  @ApiOkResponse({ type: [CustomerCreditItemDto] })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async listCustomerCredits(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<CustomerCreditItemDto[]> {
    const credits = await this.customersService.listCustomerCredits(principal, id);
    return credits.map(toCreditDto);
  }

  @Get(":id/statement")
  @RequirePermissions("customers.read")
  @ApiOperation({ summary: "Get chronological customer AR & credit account statement" })
  @ApiOkResponse({ type: CustomerStatementResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getCustomerStatement(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: CustomerStatementQueryDto,
  ): Promise<CustomerStatementResponseDto> {
    const statement = await this.customersService.getCustomerStatement(principal, id, query);
    return {
      ...statement,
      entries: statement.entries.map((entry) => ({ ...entry })),
    };
  }
}
