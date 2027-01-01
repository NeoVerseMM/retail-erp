import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import { APPROVAL_ACTIONS, type ApprovalActionType } from "../domain/approval-binding.js";
import type {
  CashCountType,
  CashMovementTypeValue,
  OpeningFloatSuggestionSource,
} from "../domain/cash-calculator.js";
import type {
  CashierCloseReasonValue,
  CashierSessionStatusValue,
  ReviewDecisionValue,
} from "../domain/cash-management.repository.js";

function parseOptionalBool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

export class CashDrawerDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Duwun Star Main Showroom" })
  readonly branchName!: string;

  @ApiProperty({ example: "MAIN-DRAWER" })
  readonly code!: string;

  @ApiProperty({ example: "Main Counter Cash Drawer" })
  readonly name!: string;

  @ApiProperty({ example: "50000" })
  readonly defaultOpeningFloat!: string;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class ListCashDrawersQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => parseOptionalBool(value))
  @IsBoolean()
  readonly includeInactive?: boolean;
}

export class CreateCashDrawerDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ example: "COUNTER-1" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  readonly code!: string;

  @ApiProperty({ example: "Counter 1 Drawer" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly name!: string;

  @ApiPropertyOptional({ example: "50000" })
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly defaultOpeningFloat?: string;
}

export class UpdateCashDrawerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly name?: string;

  @ApiPropertyOptional({ example: "50000" })
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly defaultOpeningFloat?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class PosTerminalDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty()
  readonly branchCode!: string;

  @ApiProperty()
  readonly branchName!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashDrawerId!: string;

  @ApiProperty()
  readonly cashDrawerCode!: string;

  @ApiProperty()
  readonly cashDrawerName!: string;

  @ApiProperty()
  readonly name!: string;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiProperty({ format: "uuid" })
  readonly registeredById!: string;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly revokedAt!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly revokedById!: string | null;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly lastSeenAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class ListPosTerminalsQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => parseOptionalBool(value))
  @IsBoolean()
  readonly includeRevoked?: boolean;
}

export class RegisterPosTerminalDto {
  @ApiProperty({ example: "Counter Android Tablet #1" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly name!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly cashDrawerId!: string;
}

export class RegisterPosTerminalResponseDto {
  @ApiProperty({ type: PosTerminalDto })
  readonly terminal!: PosTerminalDto;

  @ApiProperty({ description: "Plaintext device token returned exactly once upon registration." })
  readonly deviceToken!: string;

  @ApiProperty({ example: "DUWUNSTAR" })
  readonly domainCode!: string;
}

export class RevokePosTerminalDto {
  @ApiProperty({ example: "Tablet replaced" })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;
}

export class OpenCashierSessionDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly cashDrawerId?: string;

  @ApiProperty({ example: "50000" })
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly openingFloatAmount!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly openingNote?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly floatOverrideReason?: string;

  @ApiPropertyOptional({ maxLength: 256 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(256)
  readonly overrideApprovalToken?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly handoverFromSessionId?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly handoverNote?: string;
}

export class RecordCashMovementDto {
  @ApiProperty({ enum: ["CASH_DROP", "OTHER_CASH_IN"] })
  @IsIn(["CASH_DROP", "OTHER_CASH_IN"])
  readonly type!: "CASH_DROP" | "OTHER_CASH_IN";

  @ApiProperty({ example: "200000" })
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly amount!: string;

  @ApiProperty({ example: "Safe drop mid-day cash" })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(256)
  readonly approvalToken?: string;
}

export class CloseCashierSessionDto {
  @ApiProperty({ example: "728000" })
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly actualClosingCash!: string;

  @ApiProperty({ enum: ["HANDOVER", "END_OF_DAY"] })
  @IsIn(["HANDOVER", "END_OF_DAY"])
  readonly closeReason!: CashierCloseReasonValue;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly varianceReason?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly closingNote?: string;

  @ApiPropertyOptional({ example: "50000" })
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly designatedNextFloat?: string;
}

export class ReviewCashierSessionDto {
  @ApiPropertyOptional({ enum: ["APPROVED", "REJECTED"], default: "APPROVED" })
  @IsOptional()
  @IsIn(["APPROVED", "REJECTED"])
  readonly decision?: ReviewDecisionValue;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly reviewNotes?: string;

  @ApiPropertyOptional({ maxLength: 500, deprecated: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly notes?: string;
}

export class ClosingCorrectionDto {
  @ApiProperty({ example: "730000" })
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly actualClosingCash!: string;

  @ApiProperty({ example: "Found 5000 note under drawer tray" })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;
}

export class ListCashierSessionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly cashierUserId?: string;

  @ApiPropertyOptional({ enum: ["OPEN", "CLOSED", "REVIEWED", "REJECTED"] })
  @IsOptional()
  @IsIn(["OPEN", "CLOSED", "REVIEWED", "REJECTED"])
  readonly status?: CashierSessionStatusValue;

  @ApiPropertyOptional({ example: "2026-11-01" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly toDate?: string;
}

export class CashierSessionDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty()
  readonly branchCode!: string;

  @ApiProperty()
  readonly branchName!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashDrawerId!: string;

  @ApiProperty()
  readonly cashDrawerCode!: string;

  @ApiProperty()
  readonly cashDrawerName!: string;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly posTerminalId!: string | null;

  @ApiProperty()
  readonly sessionNumber!: string;

  @ApiProperty({ example: "2026-11-26" })
  readonly businessDate!: string;

  @ApiProperty({ enum: ["OPEN", "CLOSED", "REVIEWED", "REJECTED"] })
  readonly status!: CashierSessionStatusValue;

  @ApiProperty({ format: "uuid" })
  readonly cashierUserId!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashierMembershipId!: string;

  @ApiProperty()
  readonly cashierName!: string;

  @ApiProperty({ format: "date-time" })
  readonly openedAt!: string;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly openingCountId!: string | null;

  @ApiProperty()
  readonly openingFloat!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly openingNote!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly designatedNextFloat!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly floatOverrideReason!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly handoverFromSessionId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly handoverExpectedAmount!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly handoverDifference!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly handoverNote!: string | null;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly handoverAcknowledgedByOutgoingAt!: string | null;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly handoverAcknowledgedByIncomingAt!: string | null;

  @ApiPropertyOptional({ enum: ["HANDOVER", "END_OF_DAY"], nullable: true })
  readonly closeReason!: CashierCloseReasonValue | null;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly closedAt!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly closedById!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly closingCountId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly expectedClosingCash!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly actualClosingCash!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly cashVariance!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly varianceReason!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly closingNote!: string | null;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly reviewedAt!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly reviewedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reviewedByName!: string | null;

  @ApiPropertyOptional({ enum: ["APPROVED", "REJECTED"], nullable: true })
  readonly reviewDecision!: ReviewDecisionValue | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reviewNotes!: string | null;

  @ApiProperty()
  readonly version!: number;
}

export class PendingHandoverDto {
  @ApiProperty({ format: "uuid" })
  readonly sessionId!: string;

  @ApiProperty({ example: "CSH-MAIN-20261126-0001" })
  readonly sessionNumber!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashDrawerId!: string;

  @ApiProperty({ example: "MAIN-DRAWER" })
  readonly cashDrawerCode!: string;

  @ApiProperty({ example: "Main Counter Cash Drawer" })
  readonly cashDrawerName!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashierUserId!: string;

  @ApiProperty({ example: "Senior Cashier" })
  readonly cashierName!: string;

  @ApiProperty({ format: "date-time" })
  readonly closedAt!: string;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly handoverAcknowledgedByOutgoingAt!: string | null;
}

export class OpeningFloatSuggestionDto {
  @ApiProperty({ enum: ["PREVIOUS_DESIGNATED_FLOAT", "DRAWER_DEFAULT", "NONE"] })
  readonly source!: OpeningFloatSuggestionSource;

  @ApiProperty({ example: "50000" })
  readonly suggestedOpeningFloat!: string;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly previousSessionId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly previousSessionNumber!: string | null;

  @ApiProperty({ example: "50000" })
  readonly drawerDefaultOpeningFloat!: string;

  @ApiProperty()
  readonly requiresOverrideApproval!: boolean;
}

export class ActiveDrawerSessionSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly sessionId!: string;

  @ApiProperty({ example: "CSH-2026-00001" })
  readonly sessionNumber!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Shop" })
  readonly branchName!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashDrawerId!: string;

  @ApiProperty({ example: "MAIN-DRAWER" })
  readonly cashDrawerCode!: string;

  @ApiProperty({ example: "Main Counter Cash Drawer" })
  readonly cashDrawerName!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashierUserId!: string;

  @ApiProperty({ example: "Duwun Star Admin" })
  readonly cashierName!: string;

  @ApiProperty({ example: "2026-11-27" })
  readonly businessDate!: string;

  @ApiProperty({ format: "date-time" })
  readonly openedAt!: string;

  @ApiProperty()
  readonly isCurrentUser!: boolean;
}

export class CashOperationsPolicyDto {
  @ApiProperty({ example: false })
  readonly blindCloseForCashiers!: boolean;

  @ApiProperty({ enum: ["END_OF_DAY", "HANDOVER"], example: "END_OF_DAY" })
  readonly defaultCloseReason!: CashierCloseReasonValue;

  @ApiProperty({ example: true })
  readonly singleDrawerQuickMode!: boolean;
}

export class ConvertHandoverDto {
  @ApiPropertyOptional({ maxLength: 500, example: "Shop closed for the night" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly reason?: string;
}

export class CurrentCashierSessionResponseDto {
  @ApiPropertyOptional({ type: CashierSessionDto, nullable: true })
  readonly session!: CashierSessionDto | null;

  @ApiPropertyOptional({ type: ActiveDrawerSessionSummaryDto, nullable: true })
  readonly activeDrawerSession!: ActiveDrawerSessionSummaryDto | null;

  @ApiProperty({ type: [ActiveDrawerSessionSummaryDto] })
  readonly openDrawerSessions!: ActiveDrawerSessionSummaryDto[];

  @ApiProperty({ example: 1 })
  readonly activeDrawerCount!: number;

  @ApiPropertyOptional({ type: PendingHandoverDto, nullable: true })
  readonly pendingHandover!: PendingHandoverDto | null;

  @ApiPropertyOptional({ type: OpeningFloatSuggestionDto, nullable: true })
  readonly openingFloatSuggestion!: OpeningFloatSuggestionDto | null;

  @ApiProperty({ type: CashOperationsPolicyDto })
  readonly cashPolicy!: CashOperationsPolicyDto;

  @ApiProperty({ example: 0 })
  readonly pendingReviewCount!: number;
}

export class PaginatedCashierSessionsResponseDto {
  @ApiProperty({ type: [CashierSessionDto] })
  readonly data!: CashierSessionDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class CashCountLineDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly denominationValue!: string;

  @ApiProperty()
  readonly quantity!: number;

  @ApiProperty()
  readonly lineTotal!: string;
}

export class CashCountDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ enum: ["OPENING", "CLOSING", "CLOSING_CORRECTION"] })
  readonly countType!: CashCountType;

  @ApiProperty()
  readonly currencyCode!: string;

  @ApiProperty()
  readonly totalAmount!: string;

  @ApiProperty({ format: "uuid" })
  readonly countedById!: string;

  @ApiProperty({ format: "date-time" })
  readonly countedAt!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ type: [CashCountLineDto] })
  readonly lines!: CashCountLineDto[];
}

export class CashMovementDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly movementType!: CashMovementTypeValue;

  @ApiProperty({ enum: ["IN", "OUT"] })
  readonly direction!: "IN" | "OUT";

  @ApiProperty()
  readonly amount!: string;

  @ApiProperty()
  readonly sourceType!: string;

  @ApiProperty({ format: "uuid" })
  readonly sourceId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reason!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly actorId!: string;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly approvedById!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly occurredAt!: string;
}

export class SessionPaymentMethodSummaryDto {
  @ApiProperty()
  readonly paymentMethod!: string;

  @ApiProperty()
  readonly count!: number;

  @ApiProperty()
  readonly totalAmount!: string;
}

export class SessionCashBreakdownDto {
  @ApiProperty()
  readonly openingFloat!: string;

  @ApiProperty()
  readonly cashSales!: string;

  @ApiProperty()
  readonly customerCashCollections!: string;

  @ApiProperty()
  readonly otherCashIn!: string;

  @ApiProperty()
  readonly cashRefunds!: string;

  @ApiProperty()
  readonly cashExpenses!: string;

  @ApiProperty()
  readonly supplierCashPayments!: string;

  @ApiProperty()
  readonly cashDrops!: string;

  @ApiProperty()
  readonly cashPaymentReversals!: string;

  @ApiProperty()
  readonly totalCashIn!: string;

  @ApiProperty()
  readonly totalCashOut!: string;

  @ApiProperty()
  readonly expectedClosingCash!: string;
}

export class CashierSessionSummaryDto {
  @ApiProperty({ type: CashierSessionDto })
  readonly session!: CashierSessionDto;

  @ApiProperty({ example: false })
  readonly blindCountActive!: boolean;

  @ApiProperty({ example: false })
  readonly canConvertHandoverToEndOfDay!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly expectedCash!: string | null;

  @ApiPropertyOptional({ type: SessionCashBreakdownDto, nullable: true })
  readonly cashBreakdown!: SessionCashBreakdownDto | null;

  @ApiProperty()
  readonly salesCount!: number;

  @ApiProperty()
  readonly salesTotal!: string;

  @ApiProperty({ type: [SessionPaymentMethodSummaryDto] })
  readonly paymentsByMethod!: SessionPaymentMethodSummaryDto[];

  @ApiProperty({ type: [CashMovementDto] })
  readonly movements!: CashMovementDto[];

  @ApiProperty({ type: [CashCountDto] })
  readonly counts!: CashCountDto[];
}

export class CreateManagerApprovalDto {
  @ApiProperty({ enum: APPROVAL_ACTIONS })
  @IsIn(APPROVAL_ACTIONS)
  readonly action!: ApprovalActionType;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({
    type: "object",
    additionalProperties: { type: "string" },
    example: { cashierSessionId: "0193...", amount: "100000" },
  })
  @IsObject()
  readonly binding!: Record<string, string>;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly approverMembershipId!: string;

  @ApiProperty({ minLength: 6, maxLength: 8, example: "482910" })
  @IsString()
  @Matches(/^\d{6,8}$/, { message: "approverPin must be 6 to 8 digits." })
  readonly approverPin!: string;

  @ApiProperty({ example: "Mid-day cash drop to safe" })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;
}

export const APPROVER_FILTER_ACTIONS = [...APPROVAL_ACTIONS, "DISCOUNT_OVERRIDE"] as const;
export type ApproverFilterAction = (typeof APPROVER_FILTER_ACTIONS)[number];

export class ListApproversQueryDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiPropertyOptional({ enum: APPROVER_FILTER_ACTIONS })
  @IsOptional()
  @IsIn(APPROVER_FILTER_ACTIONS)
  readonly action?: ApproverFilterAction;
}

export class GetCurrentCashierSessionQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly cashDrawerId?: string;
}

export class ApproverOptionDto {
  @ApiProperty({ format: "uuid" })
  readonly membershipId!: string;

  @ApiProperty({ format: "uuid" })
  readonly userId!: string;

  @ApiProperty({ example: "Shop Manager" })
  readonly displayName!: string;
}

export class ManagerApprovalResponseDto {
  @ApiProperty()
  readonly approvalToken!: string;

  @ApiProperty({ format: "date-time" })
  readonly expiresAt!: string;

  @ApiProperty({ format: "uuid" })
  readonly approvedById!: string;

  @ApiProperty()
  readonly approvedByName!: string;

  @ApiProperty({ enum: APPROVAL_ACTIONS })
  readonly action!: ApprovalActionType;

  @ApiProperty()
  readonly bindingHash!: string;
}
