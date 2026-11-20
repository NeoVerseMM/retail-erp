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
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { ExpensesService } from "../application/expenses.service.js";
import {
  CreateExpenseCategoryDto,
  ExpenseCategoryDto,
  ListExpenseCategoriesQueryDto,
  PaginatedExpenseCategoriesResponseDto,
  UpdateExpenseCategoryDto,
} from "./expenses.dto.js";

@ApiTags("Expense Categories")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("expense-categories")
export class ExpenseCategoriesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Get()
  @ApiOperation({
    summary: "List tenant expense categories (requires expenses.write or reports.read)",
  })
  @ApiOkResponse({ type: PaginatedExpenseCategoriesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listCategories(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListExpenseCategoriesQueryDto,
  ): Promise<PaginatedExpenseCategoriesResponseDto> {
    const res = await this.expensesService.listCategories(principal, {
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
      includeArchived: query.includeArchived,
      isActive: query.isActive,
      search: query.search,
    });
    return {
      data: [...res.data],
      meta: res.meta,
    };
  }

  @Post()
  @RequirePermissions("expenses.write")
  @ApiOperation({ summary: "Create a tenant expense category" })
  @ApiCreatedResponse({ type: ExpenseCategoryDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createCategory(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() dto: CreateExpenseCategoryDto,
  ): Promise<ExpenseCategoryDto> {
    return this.expensesService.createCategory(principal, dto);
  }

  @Patch(":id")
  @RequirePermissions("expenses.write")
  @ApiOperation({ summary: "Update or archive a tenant expense category" })
  @ApiOkResponse({ type: ExpenseCategoryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async updateCategory(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseCategoryDto,
  ): Promise<ExpenseCategoryDto> {
    return this.expensesService.updateCategory(principal, id, dto);
  }
}
