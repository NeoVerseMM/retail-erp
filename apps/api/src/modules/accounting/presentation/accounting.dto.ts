import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import {
  GL_ACCOUNT_TYPES,
  GL_CASH_FLOW_CATEGORIES,
  GL_NORMAL_BALANCES,
  type GlAccountTypeValue,
  type GlCashFlowCategoryValue,
  type GlNormalBalanceValue,
  JOURNAL_ENTRY_STATUSES,
  JOURNAL_SOURCE_TYPES,
  type JournalEntryStatusValue,
  type JournalSourceTypeValue,
} from "../domain/chart-of-accounts.js";

const MONEY_STRING_REGEX = /^\d+(?:\.\d{1,2})?$/;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function transformOptionalBoolean({ value }: { value: unknown }): boolean | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true" || value === "1") {
    return true;
  }
  if (value === "false" || value === "0") {
    return false;
  }
  return Boolean(value);
}

// =============================================================================
// Chart of Accounts DTOs
// =============================================================================

export class ListGlAccountsQueryDto {
  @ApiPropertyOptional({ enum: GL_ACCOUNT_TYPES })
  @IsOptional()
  @IsIn(GL_ACCOUNT_TYPES)
  accountType?: GlAccountTypeValue;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(transformOptionalBoolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class CreateGlAccountDto {
  @ApiProperty({ example: "6200" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(24)
  code!: string;

  @ApiProperty({ example: "Marketing & Advertising Expense" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  nameSecondary?: string | null;

  @ApiProperty({ enum: GL_ACCOUNT_TYPES })
  @IsIn(GL_ACCOUNT_TYPES)
  accountType!: GlAccountTypeValue;

  @ApiPropertyOptional({ enum: GL_NORMAL_BALANCES })
  @IsOptional()
  @IsIn(GL_NORMAL_BALANCES)
  normalBalance?: GlNormalBalanceValue;

  @ApiPropertyOptional({ enum: GL_CASH_FLOW_CATEGORIES })
  @IsOptional()
  @IsIn(GL_CASH_FLOW_CATEGORIES)
  cashFlowCategory?: GlCashFlowCategoryValue;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  description?: string | null;
}

export class UpdateGlAccountDto {
  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  nameSecondary?: string | null;

  @ApiPropertyOptional({ enum: GL_CASH_FLOW_CATEGORIES })
  @IsOptional()
  @IsIn(GL_CASH_FLOW_CATEGORIES)
  cashFlowCategory?: GlCashFlowCategoryValue;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  description?: string | null;
}

export class GlAccountDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  nameSecondary!: string | null;

  @ApiProperty({ enum: GL_ACCOUNT_TYPES })
  accountType!: GlAccountTypeValue;

  @ApiProperty({ enum: GL_NORMAL_BALANCES })
  normalBalance!: GlNormalBalanceValue;

  @ApiProperty({ enum: GL_CASH_FLOW_CATEGORIES })
  cashFlowCategory!: GlCashFlowCategoryValue;

  @ApiPropertyOptional({ nullable: true })
  systemRole!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  parentId!: string | null;

  @ApiProperty()
  isSystem!: boolean;

  @ApiProperty()
  isActive!: boolean;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ example: "150000.00" })
  debitTotal!: string;

  @ApiProperty({ example: "25000.00" })
  creditTotal!: string;

  @ApiProperty({ example: "125000.00" })
  currentBalance!: string;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;

  @ApiProperty({ format: "date-time" })
  updatedAt!: string;
}

export class GlAccountListResponseDto {
  @ApiProperty()
  currency!: string;

  @ApiProperty()
  currencyScale!: number;

  @ApiProperty({ type: [GlAccountDto] })
  data!: GlAccountDto[];
}

// =============================================================================
// Journal Entries DTOs
// =============================================================================

export class ListJournalEntriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ enum: JOURNAL_SOURCE_TYPES })
  @IsOptional()
  @IsIn(JOURNAL_SOURCE_TYPES)
  sourceType?: JournalSourceTypeValue;

  @ApiPropertyOptional({ enum: JOURNAL_ENTRY_STATUSES })
  @IsOptional()
  @IsIn(JOURNAL_ENTRY_STATUSES)
  status?: JournalEntryStatusValue;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({ example: "2026-12-01" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  fromDate?: string;

  @ApiPropertyOptional({ example: "2026-12-31" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  toDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class CreateManualJournalLineDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  accountId!: string;

  @ApiPropertyOptional({ example: "50000.00" })
  @IsOptional()
  @TrimString()
  @Matches(MONEY_STRING_REGEX)
  debit?: string;

  @ApiPropertyOptional({ example: "0.00" })
  @IsOptional()
  @TrimString()
  @Matches(MONEY_STRING_REGEX)
  credit?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(240)
  description?: string | null;
}

export class CreateManualJournalEntryDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  branchId?: string | null;

  @ApiPropertyOptional({ example: "2026-12-23" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(40)
  entryDate?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  referenceNo?: string | null;

  @ApiProperty({ example: "Owner initial cash injection" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  memo!: string;

  @ApiProperty({ type: [CreateManualJournalLineDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => CreateManualJournalLineDto)
  lines!: CreateManualJournalLineDto[];
}

export class ReverseJournalEntryDto {
  @ApiProperty({ example: "Entered wrong amount; posting corrected entry." })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class JournalLineDetailDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  lineNo!: number;

  @ApiProperty({ format: "uuid" })
  accountId!: string;

  @ApiProperty()
  accountCode!: string;

  @ApiProperty()
  accountName!: string;

  @ApiPropertyOptional({ nullable: true })
  accountNameSecondary!: string | null;

  @ApiProperty({ enum: GL_ACCOUNT_TYPES })
  accountType!: GlAccountTypeValue;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  branchId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  branchCode!: string | null;

  @ApiProperty()
  debit!: string;

  @ApiProperty()
  credit!: string;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;
}

export class JournalEntrySummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  branchId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  branchCode!: string | null;

  @ApiPropertyOptional({ nullable: true })
  branchName!: string | null;

  @ApiProperty()
  entryNumber!: string;

  @ApiProperty({ format: "date-time" })
  entryDate!: string;

  @ApiProperty({ enum: JOURNAL_ENTRY_STATUSES })
  status!: JournalEntryStatusValue;

  @ApiProperty({ enum: JOURNAL_SOURCE_TYPES })
  sourceType!: JournalSourceTypeValue;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  sourceId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  referenceNo!: string | null;

  @ApiProperty()
  memo!: string;

  @ApiProperty()
  totalDebit!: string;

  @ApiProperty()
  totalCredit!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  reversedEntryId!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  reversedByEntryId!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  reversedAt!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  reversedById!: string | null;

  @ApiProperty()
  lineCount!: number;

  @ApiProperty({ format: "uuid" })
  createdById!: string;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;
}

export class JournalEntryDetailDto extends JournalEntrySummaryDto {
  @ApiProperty({ type: [JournalLineDetailDto] })
  lines!: JournalLineDetailDto[];
}

export class PaginatedJournalEntriesResponseDto {
  @ApiProperty({ type: [JournalEntrySummaryDto] })
  data!: JournalEntrySummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

// =============================================================================
// Account Ledger & Statutory Financial Statement DTOs
// =============================================================================

export class AccountLedgerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ example: "2026-12-01" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  fromDate?: string;

  @ApiPropertyOptional({ example: "2026-12-31" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  toDate?: string;
}

export class AccountLedgerLineDto {
  @ApiProperty({ format: "uuid" })
  lineId!: string;

  @ApiProperty({ format: "uuid" })
  journalEntryId!: string;

  @ApiProperty()
  entryNumber!: string;

  @ApiProperty({ format: "date-time" })
  entryDate!: string;

  @ApiProperty({ enum: JOURNAL_ENTRY_STATUSES })
  status!: JournalEntryStatusValue;

  @ApiProperty({ enum: JOURNAL_SOURCE_TYPES })
  sourceType!: JournalSourceTypeValue;

  @ApiPropertyOptional({ nullable: true })
  referenceNo!: string | null;

  @ApiProperty()
  memo!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  branchId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  branchCode!: string | null;

  @ApiProperty()
  debit!: string;

  @ApiProperty()
  credit!: string;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiPropertyOptional({ nullable: true })
  runningBalance!: string | null;
}

export class AccountLedgerResponseDto {
  @ApiProperty()
  currency!: string;

  @ApiProperty()
  currencyScale!: number;

  @ApiProperty({ type: GlAccountDto })
  account!: GlAccountDto;

  @ApiPropertyOptional({ nullable: true })
  fromDate!: string | null;

  @ApiPropertyOptional({ nullable: true })
  toDate!: string | null;

  @ApiProperty()
  openingBalance!: string;

  @ApiProperty()
  periodDebitTotal!: string;

  @ApiProperty()
  periodCreditTotal!: string;

  @ApiProperty()
  closingBalance!: string;

  @ApiProperty({ type: [AccountLedgerLineDto] })
  data!: AccountLedgerLineDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

export class TrialBalanceQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ example: "2026-12-01" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  fromDate?: string;

  @ApiPropertyOptional({ example: "2026-12-31" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  asOfDate?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(transformOptionalBoolean)
  @IsBoolean()
  includeZero?: boolean;
}

export class TrialBalanceRowDto {
  @ApiProperty({ format: "uuid" })
  accountId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  nameSecondary!: string | null;

  @ApiProperty({ enum: GL_ACCOUNT_TYPES })
  accountType!: GlAccountTypeValue;

  @ApiProperty({ enum: GL_NORMAL_BALANCES })
  normalBalance!: GlNormalBalanceValue;

  @ApiProperty()
  openingDebit!: string;

  @ApiProperty()
  openingCredit!: string;

  @ApiProperty()
  periodDebit!: string;

  @ApiProperty()
  periodCredit!: string;

  @ApiProperty()
  endingDebit!: string;

  @ApiProperty()
  endingCredit!: string;
}

export class TrialBalanceResponseDto {
  @ApiProperty()
  currency!: string;

  @ApiProperty()
  currencyScale!: number;

  @ApiPropertyOptional({ nullable: true })
  fromDate!: string | null;

  @ApiProperty()
  asOfDate!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  branchId!: string | null;

  @ApiProperty()
  totalOpeningDebit!: string;

  @ApiProperty()
  totalOpeningCredit!: string;

  @ApiProperty()
  totalPeriodDebit!: string;

  @ApiProperty()
  totalPeriodCredit!: string;

  @ApiProperty()
  totalEndingDebit!: string;

  @ApiProperty()
  totalEndingCredit!: string;

  @ApiProperty()
  isBalanced!: boolean;

  @ApiProperty({ type: [TrialBalanceRowDto] })
  rows!: TrialBalanceRowDto[];
}

export class BalanceSheetQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ example: "2026-12-31" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  asOfDate?: string;
}

export class BalanceSheetLineDto {
  @ApiProperty({ format: "uuid" })
  accountId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  nameSecondary!: string | null;

  @ApiProperty({ enum: GL_NORMAL_BALANCES })
  normalBalance!: GlNormalBalanceValue;

  @ApiProperty()
  balance!: string;
}

export class BalanceSheetResponseDto {
  @ApiProperty()
  currency!: string;

  @ApiProperty()
  currencyScale!: number;

  @ApiProperty()
  asOfDate!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  branchId!: string | null;

  @ApiProperty({ type: [BalanceSheetLineDto] })
  assets!: BalanceSheetLineDto[];

  @ApiProperty({ type: [BalanceSheetLineDto] })
  liabilities!: BalanceSheetLineDto[];

  @ApiProperty({ type: [BalanceSheetLineDto] })
  equity!: BalanceSheetLineDto[];

  @ApiProperty()
  currentPeriodNetIncome!: string;

  @ApiProperty()
  totalAssets!: string;

  @ApiProperty()
  totalLiabilities!: string;

  @ApiProperty()
  totalEquity!: string;

  @ApiProperty()
  totalLiabilitiesAndEquity!: string;

  @ApiProperty()
  isBalanced!: boolean;
}

export class CashFlowStatementQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ example: "2026-12-01" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  fromDate?: string;

  @ApiPropertyOptional({ example: "2026-12-31" })
  @IsOptional()
  @Matches(DATE_ONLY_REGEX)
  toDate?: string;
}

export class CashFlowActivityItemDto {
  @ApiProperty({ format: "uuid" })
  accountId!: string;

  @ApiProperty()
  accountCode!: string;

  @ApiProperty()
  accountName!: string;

  @ApiPropertyOptional({ nullable: true })
  accountNameSecondary!: string | null;

  @ApiProperty()
  netCashFlow!: string;
}

export class CashFlowStatementResponseDto {
  @ApiProperty()
  currency!: string;

  @ApiProperty()
  currencyScale!: number;

  @ApiProperty()
  fromDate!: string;

  @ApiProperty()
  toDate!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  branchId!: string | null;

  @ApiProperty()
  openingCashBalance!: string;

  @ApiProperty({ type: [CashFlowActivityItemDto] })
  operatingActivities!: CashFlowActivityItemDto[];

  @ApiProperty({ type: [CashFlowActivityItemDto] })
  investingActivities!: CashFlowActivityItemDto[];

  @ApiProperty({ type: [CashFlowActivityItemDto] })
  financingActivities!: CashFlowActivityItemDto[];

  @ApiProperty()
  netOperatingCashFlow!: string;

  @ApiProperty()
  netInvestingCashFlow!: string;

  @ApiProperty()
  netFinancingCashFlow!: string;

  @ApiProperty()
  netCashChange!: string;

  @ApiProperty()
  closingCashBalance!: string;

  @ApiProperty()
  actualEndingCashBalance!: string;

  @ApiProperty()
  isReconciled!: boolean;
}
