import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/shared-utils";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { extractRequiredIdempotencyKey } from "../../../common/presentation/idempotency.helper.js";
import { ExpensesService } from "../application/expenses.service.js";
import {
  AttachExpenseReceiptDto,
  CreateExpenseDto,
  ExpenseDto,
  ListExpensesQueryDto,
  PaginatedExpensesResponseDto,
  VoidExpenseDto,
} from "./expenses.dto.js";

@ApiTags("Expenses")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("expenses")
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Get()
  @ApiOperation({
    summary: "List branch-scoped operating expenses (requires expenses.write or reports.read)",
  })
  @ApiOkResponse({ type: PaginatedExpensesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listExpenses(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListExpensesQueryDto,
  ): Promise<PaginatedExpensesResponseDto> {
    const res = await this.expensesService.listExpenses(principal, {
      page: query.page,
      limit: query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      branchId: query.branchId,
      categoryId: query.categoryId,
      status: query.status,
      fromDate: query.fromDate,
      toDate: query.toDate,
      search: query.search,
    });
    return {
      data: [...res.data],
      meta: res.meta,
    };
  }

  @Get(":id")
  @ApiOperation({ summary: "Get single expense entry details" })
  @ApiOkResponse({ type: ExpenseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getExpense(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ExpenseDto> {
    return this.expensesService.getExpenseById(principal, id);
  }

  @Post()
  @RequirePermissions("expenses.write")
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true })
  @ApiOperation({ summary: "Record a new operating expense entry (idempotent)" })
  @ApiCreatedResponse({ type: ExpenseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createExpense(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: CreateExpenseDto,
  ): Promise<ExpenseDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.expensesService.createExpense(principal, idempotencyKey, dto);
    if (result.replayed) {
      res.status(result.statusCode);
    }
    return result.data;
  }

  @Post(":id/void")
  @RequirePermissions("expenses.write")
  @HttpCode(HttpStatus.OK)
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true })
  @ApiOperation({ summary: "Auditably void a posted operating expense (idempotent)" })
  @ApiOkResponse({ type: ExpenseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async voidExpense(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: VoidExpenseDto,
  ): Promise<ExpenseDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.expensesService.voidExpense(
      principal,
      id,
      idempotencyKey,
      dto.reason,
    );
    if (result.replayed) {
      res.status(result.statusCode);
    }
    return result.data;
  }

  @Post(":id/attachment")
  @RequirePermissions("expenses.write")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Attach a verified EXPENSE receipt upload to a posted expense" })
  @ApiOkResponse({ type: ExpenseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async attachReceipt(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AttachExpenseReceiptDto,
  ): Promise<ExpenseDto> {
    return this.expensesService.attachReceipt(principal, id, dto.attachmentId);
  }
}
