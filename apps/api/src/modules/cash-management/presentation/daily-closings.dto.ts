import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsNotEmpty,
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
import type { DailyClosingStatusValue } from "../domain/daily-closing-calculator.js";

const BUSINESS_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class DailyClosingPreviewQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ example: "2026-11-26" })
  @IsOptional()
  @Matches(BUSINESS_DATE_PATTERN, { message: "businessDate must be YYYY-MM-DD." })
  readonly businessDate?: string;
}

export class ListDailyClosingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ enum: ["OPEN", "CONFIRMED", "REOPENED"] })
  @IsOptional()
  @IsIn(["OPEN", "CONFIRMED", "REOPENED"])
  readonly status?: DailyClosingStatusValue;

  @ApiPropertyOptional({ example: "2026-11-01" })
  @IsOptional()
  @Matches(BUSINESS_DATE_PATTERN)
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30" })
  @IsOptional()
  @Matches(BUSINESS_DATE_PATTERN)
  readonly toDate?: string;
}

export class ConfirmDailyClosingDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ example: "2026-11-26" })
  @Matches(BUSINESS_DATE_PATTERN, { message: "businessDate must be YYYY-MM-DD." })
  readonly businessDate!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string;
}

export class ReopenDailyClosingDto {
  @ApiProperty({ example: "Need to record forgotten supplier cash payment" })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(1000)
  readonly reason!: string;
}

export class DailyClosingMethodTotalDto {
  @ApiProperty()
  readonly paymentMethod!: string;

  @ApiProperty()
  readonly count!: number;

  @ApiProperty()
  readonly totalAmount!: string;
}

export class DailyClosingCashierSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly cashierUserId!: string;

  @ApiProperty()
  readonly cashierName!: string;

  @ApiProperty()
  readonly sessionCount!: number;

  @ApiProperty()
  readonly openSessionCount!: number;

  @ApiProperty({ type: [String] })
  readonly sessionNumbers!: readonly string[];

  @ApiProperty()
  readonly salesCount!: number;

  @ApiProperty()
  readonly salesTotal!: string;

  @ApiProperty()
  readonly cashSales!: string;

  @ApiProperty()
  readonly mmqrSales!: string;

  @ApiProperty()
  readonly kpaySales!: string;

  @ApiProperty()
  readonly otherPayments!: string;

  @ApiProperty()
  readonly openingFloatTotal!: string;

  @ApiProperty()
  readonly cashInTotal!: string;

  @ApiProperty()
  readonly cashOutTotal!: string;

  @ApiProperty()
  readonly cashDropsTotal!: string;

  @ApiProperty()
  readonly expectedClosingCash!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly actualClosingCash!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly cashVariance!: string | null;

  @ApiProperty()
  readonly handoverDifferenceTotal!: string;
}

export class DailyClosingSessionItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly sessionNumber!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashDrawerId!: string;

  @ApiProperty()
  readonly cashDrawerCode!: string;

  @ApiProperty()
  readonly cashDrawerName!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashierUserId!: string;

  @ApiProperty()
  readonly cashierName!: string;

  @ApiProperty({ enum: ["OPEN", "CLOSED", "REVIEWED", "REJECTED"] })
  readonly status!: string;

  @ApiPropertyOptional({ enum: ["APPROVED", "REJECTED"], nullable: true })
  readonly reviewDecision!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly reviewedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reviewedByName!: string | null;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly reviewedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reviewNotes!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly closeReason!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly openedAt!: string;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly closedAt!: string | null;

  @ApiProperty()
  readonly openingFloat!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly openingNote!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly closingNote!: string | null;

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

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly expectedClosingCash!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly actualClosingCash!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly cashVariance!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly varianceReason!: string | null;
}

export class DailyClosingMetricsDto {
  @ApiProperty()
  readonly salesCount!: number;

  @ApiProperty()
  readonly totalSales!: string;

  @ApiProperty()
  readonly cashSales!: string;

  @ApiProperty()
  readonly mmqrSales!: string;

  @ApiProperty()
  readonly kpaySales!: string;

  @ApiProperty()
  readonly bankCardSales!: string;

  @ApiProperty()
  readonly otherSales!: string;

  @ApiProperty()
  readonly creditSales!: string;

  @ApiProperty()
  readonly customerCollections!: string;

  @ApiProperty()
  readonly customerCashCollections!: string;

  @ApiProperty()
  readonly customerMmqrCollections!: string;

  @ApiProperty()
  readonly customerKpayCollections!: string;

  @ApiProperty()
  readonly refundsCount!: number;

  @ApiProperty()
  readonly refundsTotal!: string;

  @ApiProperty()
  readonly cashRefundsTotal!: string;

  @ApiProperty()
  readonly nonCashRefundsTotal!: string;

  @ApiProperty()
  readonly creditNoteRefundsTotal!: string;

  @ApiProperty()
  readonly discountsTotal!: string;

  @ApiProperty()
  readonly expensesCount!: number;

  @ApiProperty()
  readonly expensesTotal!: string;

  @ApiProperty()
  readonly cashExpensesDrawer!: string;

  @ApiProperty()
  readonly cashExpensesOffDrawer!: string;

  @ApiProperty({ type: [DailyClosingMethodTotalDto] })
  readonly expensesByMethod!: DailyClosingMethodTotalDto[];

  @ApiProperty()
  readonly supplierPaymentsCount!: number;

  @ApiProperty()
  readonly supplierPaymentsTotal!: string;

  @ApiProperty()
  readonly cashSupplierPaymentsDrawer!: string;

  @ApiProperty()
  readonly cashSupplierPaymentsOffDrawer!: string;

  @ApiProperty({ type: [DailyClosingMethodTotalDto] })
  readonly supplierPaymentsByMethod!: DailyClosingMethodTotalDto[];

  @ApiProperty({ type: [DailyClosingMethodTotalDto] })
  readonly nonCashReconciliation!: DailyClosingMethodTotalDto[];

  @ApiProperty()
  readonly openingCashTotal!: string;

  @ApiProperty()
  readonly drawerCashInTotal!: string;

  @ApiProperty()
  readonly drawerCashOutTotal!: string;

  @ApiProperty()
  readonly cashDropsTotal!: string;

  @ApiProperty()
  readonly otherCashInTotal!: string;

  @ApiProperty()
  readonly expectedClosingCash!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly actualClosingCash!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly cashVariance!: string | null;

  @ApiProperty()
  readonly sessionCount!: number;

  @ApiProperty()
  readonly openSessionCount!: number;

  @ApiProperty()
  readonly unreviewedSessionCount!: number;

  @ApiProperty()
  readonly rejectedSessionCount!: number;

  @ApiProperty()
  readonly unapprovedVarianceSessionCount!: number;

  @ApiProperty({
    enum: ["NO_SESSIONS", "ALL_APPROVED", "PENDING_REVIEW", "PENDING_VARIANCE_REVIEW", "REJECTED"],
  })
  readonly managerReviewStatus!: string;
}

export class DailyClosingPreviewDto {
  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty()
  readonly branchCode!: string;

  @ApiProperty()
  readonly branchName!: string;

  @ApiProperty({ example: "2026-11-26" })
  readonly businessDate!: string;

  @ApiProperty({ example: "MMK" })
  readonly currencyCode!: string;

  @ApiProperty({ example: "Asia/Yangon" })
  readonly timezone!: string;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly closingId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly closingNumber!: string | null;

  @ApiProperty({ enum: ["OPEN", "CONFIRMED", "REOPENED"] })
  readonly status!: DailyClosingStatusValue;

  @ApiProperty()
  readonly canConfirm!: boolean;

  @ApiProperty({ type: [String] })
  readonly blockingReasons!: readonly string[];

  @ApiProperty({ type: [String] })
  readonly warnings!: readonly string[];

  @ApiProperty({ type: DailyClosingMetricsDto })
  readonly metrics!: DailyClosingMetricsDto;

  @ApiProperty({ type: [DailyClosingCashierSummaryDto] })
  readonly cashierSummaries!: DailyClosingCashierSummaryDto[];

  @ApiProperty({ type: [DailyClosingSessionItemDto] })
  readonly sessions!: DailyClosingSessionItemDto[];
}

export class DailyClosingSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty()
  readonly branchCode!: string;

  @ApiProperty()
  readonly branchName!: string;

  @ApiProperty()
  readonly closingNumber!: string;

  @ApiProperty({ example: "2026-11-26" })
  readonly businessDate!: string;

  @ApiProperty({ enum: ["OPEN", "CONFIRMED", "REOPENED"] })
  readonly status!: DailyClosingStatusValue;

  @ApiProperty()
  readonly currencyCode!: string;

  @ApiProperty()
  readonly totalSales!: string;

  @ApiProperty()
  readonly cashSales!: string;

  @ApiProperty()
  readonly mmqrSales!: string;

  @ApiProperty()
  readonly kpaySales!: string;

  @ApiProperty()
  readonly bankCardSales!: string;

  @ApiProperty()
  readonly otherSales!: string;

  @ApiProperty()
  readonly creditSales!: string;

  @ApiProperty()
  readonly customerCollections!: string;

  @ApiProperty()
  readonly customerCashCollections!: string;

  @ApiProperty()
  readonly refundsTotal!: string;

  @ApiProperty()
  readonly discountsTotal!: string;

  @ApiProperty()
  readonly expensesTotal!: string;

  @ApiProperty()
  readonly supplierPaymentsTotal!: string;

  @ApiProperty()
  readonly openingCashTotal!: string;

  @ApiProperty()
  readonly expectedClosingCash!: string;

  @ApiProperty()
  readonly actualClosingCash!: string;

  @ApiProperty()
  readonly cashVariance!: string;

  @ApiProperty()
  readonly sessionCount!: number;

  @ApiProperty({ format: "uuid" })
  readonly confirmedById!: string;

  @ApiProperty()
  readonly confirmedByName!: string;

  @ApiProperty({ format: "date-time" })
  readonly confirmedAt!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;

  @ApiProperty()
  readonly reopenCount!: number;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly lastReopenedAt!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly lastReopenedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly lastReopenedByName!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly lastReopenReason!: string | null;

  @ApiProperty()
  readonly version!: number;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class DailyClosingSnapshotDataDto {
  @ApiProperty({ type: DailyClosingMetricsDto })
  readonly metrics!: DailyClosingMetricsDto;

  @ApiProperty({ type: [DailyClosingCashierSummaryDto] })
  readonly cashierSummaries!: DailyClosingCashierSummaryDto[];

  @ApiProperty({ type: [DailyClosingSessionItemDto] })
  readonly sessions!: DailyClosingSessionItemDto[];
}

export class DailyClosingSnapshotDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly snapshotVersion!: number;

  @ApiProperty({ enum: ["CONFIRMED", "REOPENED"] })
  readonly action!: "CONFIRMED" | "REOPENED";

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reason!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly actorId!: string;

  @ApiProperty()
  readonly actorName!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class DailyClosingDetailDto extends DailyClosingSummaryDto {
  @ApiPropertyOptional({ type: DailyClosingSnapshotDataDto, nullable: true })
  readonly snapshot!: DailyClosingSnapshotDataDto | null;

  @ApiProperty({ type: [DailyClosingSnapshotDto] })
  readonly snapshots!: DailyClosingSnapshotDto[];
}

export class PaginatedDailyClosingsResponseDto {
  @ApiProperty({ type: [DailyClosingSummaryDto] })
  readonly data!: DailyClosingSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
