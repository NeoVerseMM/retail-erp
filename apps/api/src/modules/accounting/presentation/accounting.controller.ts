import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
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
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { extractRequiredIdempotencyKey } from "../../../common/presentation/idempotency.helper.js";
import { AccountingService } from "../application/accounting.service.js";
import {
  AccountLedgerQueryDto,
  AccountLedgerResponseDto,
  BalanceSheetQueryDto,
  BalanceSheetResponseDto,
  CashFlowStatementQueryDto,
  CashFlowStatementResponseDto,
  CreateGlAccountDto,
  CreateManualJournalEntryDto,
  GlAccountDto,
  GlAccountListResponseDto,
  JournalEntryDetailDto,
  ListGlAccountsQueryDto,
  ListJournalEntriesQueryDto,
  PaginatedJournalEntriesResponseDto,
  ReverseJournalEntryDto,
  TrialBalanceQueryDto,
  TrialBalanceResponseDto,
  UpdateGlAccountDto,
} from "./accounting.dto.js";

@ApiTags("Accounting & General Ledger")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
@ApiForbiddenResponse({ type: ApiErrorResponseDto })
@RequireAudience("STAFF")
@Controller("accounting")
export class AccountingController {
  constructor(private readonly accountingService: AccountingService) {}

  @Get("accounts")
  @RequirePermissions("accounting.read")
  @ApiOperation({ summary: "List Chart of Accounts with live balances" })
  @ApiOkResponse({ type: GlAccountListResponseDto })
  async listAccounts(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListGlAccountsQueryDto,
  ) {
    return this.accountingService.listAccounts(principal, query);
  }

  @Post("accounts")
  @RequirePermissions("accounting.write")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a custom Chart of Accounts entry" })
  @ApiCreatedResponse({ type: GlAccountDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createAccount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateGlAccountDto,
  ) {
    return this.accountingService.createAccount(principal, body);
  }

  @Patch("accounts/:id")
  @RequirePermissions("accounting.write")
  @ApiOperation({ summary: "Update a Chart of Accounts entry" })
  @ApiOkResponse({ type: GlAccountDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async updateAccount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateGlAccountDto,
  ) {
    return this.accountingService.updateAccount(principal, id, body);
  }

  @Get("accounts/:id/ledger")
  @RequirePermissions("accounting.read")
  @ApiOperation({ summary: "View paginated General Ledger running-balance history for an account" })
  @ApiOkResponse({ type: AccountLedgerResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getAccountLedger(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: AccountLedgerQueryDto,
  ) {
    return this.accountingService.getAccountLedger(principal, id, {
      branchId: query.branchId,
      fromDate: query.fromDate,
      toDate: query.toDate,
      page: query.page ?? 1,
      limit: query.limit ?? 50,
    });
  }

  @Get("journal-entries")
  @RequirePermissions("accounting.read")
  @ApiOperation({ summary: "List double-entry journal entries" })
  @ApiOkResponse({ type: PaginatedJournalEntriesResponseDto })
  async listJournalEntries(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListJournalEntriesQueryDto,
  ) {
    return this.accountingService.listJournalEntries(principal, {
      page: query.page ?? 1,
      limit: query.limit ?? 25,
      sortOrder: query.sortOrder ?? "desc",
      branchId: query.branchId,
      sourceType: query.sourceType,
      status: query.status,
      accountId: query.accountId,
      fromDate: query.fromDate,
      toDate: query.toDate,
      search: query.search,
    });
  }

  @Get("journal-entries/:id")
  @RequirePermissions("accounting.read")
  @ApiOperation({ summary: "Get full detail and balanced lines of a journal entry" })
  @ApiOkResponse({ type: JournalEntryDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getJournalEntry(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.accountingService.getJournalEntry(principal, id);
  }

  @Post("journal-entries")
  @RequirePermissions("accounting.write")
  @HttpCode(HttpStatus.CREATED)
  @ApiHeader({ name: "Idempotency-Key", required: true })
  @ApiOperation({ summary: "Post a balanced manual double-entry journal entry" })
  @ApiCreatedResponse({ type: JournalEntryDetailDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createManualJournalEntry(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Body() body: CreateManualJournalEntryDto,
  ) {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.accountingService.createManualJournalEntry(
      principal,
      idempotencyKey,
      body,
    );
    return result.data;
  }

  @Post("journal-entries/:id/reverse")
  @RequirePermissions("accounting.write")
  @HttpCode(HttpStatus.CREATED)
  @ApiHeader({ name: "Idempotency-Key", required: true })
  @ApiOperation({ summary: "Create an immutable reversing journal entry for a posted entry" })
  @ApiCreatedResponse({ type: JournalEntryDetailDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async reverseJournalEntry(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: RequestWithContext,
    @Body() body: ReverseJournalEntryDto,
  ) {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.accountingService.reverseJournalEntry(
      principal,
      id,
      idempotencyKey,
      body.reason,
    );
    return result.data;
  }

  @Get("reports/trial-balance")
  @RequirePermissions("accounting.read")
  @ApiOperation({ summary: "Generate Trial Balance from double-entry General Ledger" })
  @ApiOkResponse({ type: TrialBalanceResponseDto })
  async getTrialBalance(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: TrialBalanceQueryDto,
  ) {
    return this.accountingService.getTrialBalance(principal, query);
  }

  @Get("reports/balance-sheet")
  @RequirePermissions("accounting.read")
  @ApiOperation({ summary: "Generate Balance Sheet (Assets = Liabilities + Equity)" })
  @ApiOkResponse({ type: BalanceSheetResponseDto })
  async getBalanceSheet(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: BalanceSheetQueryDto,
  ) {
    return this.accountingService.getBalanceSheet(principal, query);
  }

  @Get("reports/cash-flow")
  @RequirePermissions("accounting.read")
  @ApiOperation({ summary: "Generate Direct-Method Cash Flow Statement reconciled to GL cash" })
  @ApiOkResponse({ type: CashFlowStatementResponseDto })
  async getCashFlowStatement(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: CashFlowStatementQueryDto,
  ) {
    return this.accountingService.getCashFlowStatement(principal, query);
  }
}
