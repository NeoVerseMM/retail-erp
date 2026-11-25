import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN, PERCENT_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Type } from "class-transformer";
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import type { LoyaltyRuleTypeValue } from "../domain/loyalty-calculator.js";

const DECIMAL_STRING_PATTERN = /^[+-]?\d+(\.\d{1,4})?$/;
const UNSIGNED_DECIMAL_PATTERN = /^\d+(\.\d{1,4})?$/;
const RULE_TYPES: readonly LoyaltyRuleTypeValue[] = ["EARN_ON_PAID", "REDEEM_VALUE", "BONUS"];

export class UpsertLoyaltyProgramDto {
  @ApiProperty({ maxLength: 120 })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;

  @ApiProperty({ example: "100.0000" })
  @TrimString()
  @IsString()
  @Matches(UNSIGNED_DECIMAL_PATTERN)
  pointsCurrencyRatio!: string;

  @ApiPropertyOptional({ nullable: true, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expiryDays?: number | null;

  @ApiProperty({ default: false })
  @IsBoolean()
  allowNegativeClawback!: boolean;
}

export class CreateLoyaltyRuleDto {
  @ApiProperty({ enum: RULE_TYPES })
  @IsEnum(["EARN_ON_PAID", "REDEEM_VALUE", "BONUS"])
  ruleType!: LoyaltyRuleTypeValue;

  @ApiProperty({ example: "0.00" })
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  minEligibleAmount!: string;

  @ApiProperty({ example: "0.0100" })
  @TrimString()
  @IsString()
  @Matches(UNSIGNED_DECIMAL_PATTERN)
  pointsPerUnit!: string;

  @ApiProperty({ example: "50.00" })
  @TrimString()
  @IsString()
  @Matches(PERCENT_INPUT_PATTERN)
  maxRedeemPercent!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;
}

export class UpdateLoyaltyRuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  minEligibleAmount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(UNSIGNED_DECIMAL_PATTERN)
  pointsPerUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(PERCENT_INPUT_PATTERN)
  maxRedeemPercent?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AdjustLoyaltyPointsDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  customerId!: string;

  @ApiProperty({ example: "100.0000" })
  @TrimString()
  @IsString()
  @Matches(DECIMAL_STRING_PATTERN)
  pointsDelta!: string;

  @ApiProperty({ maxLength: 500 })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  notes!: string;
}

export class LoyaltyAccountQueryDto extends PaginationQueryDto {}

export class LoyaltyProgramDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  pointsCurrencyRatio!: string;

  @ApiPropertyOptional({ nullable: true })
  expiryDays!: number | null;

  @ApiProperty()
  allowNegativeClawback!: boolean;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class LoyaltyRuleDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  programId!: string;

  @ApiProperty({ enum: RULE_TYPES })
  ruleType!: LoyaltyRuleTypeValue;

  @ApiProperty()
  minEligibleAmount!: string;

  @ApiProperty()
  pointsPerUnit!: string;

  @ApiProperty()
  maxRedeemPercent!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class LoyaltyProgramBundleDto {
  @ApiPropertyOptional({ type: LoyaltyProgramDto, nullable: true })
  program!: LoyaltyProgramDto | null;

  @ApiProperty({ type: [LoyaltyRuleDto] })
  rules!: readonly LoyaltyRuleDto[];
}

export class LoyaltyTransactionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  accountId!: string;

  @ApiProperty()
  customerId!: string;

  @ApiProperty()
  txType!: string;

  @ApiProperty()
  pointsDelta!: string;

  @ApiProperty()
  balanceAfter!: string;

  @ApiProperty()
  referenceType!: string;

  @ApiPropertyOptional({ nullable: true })
  referenceId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes!: string | null;

  @ApiProperty()
  createdAt!: string;
}

export class CustomerLoyaltySummaryDto {
  @ApiProperty()
  customerId!: string;

  @ApiProperty()
  customerName!: string;

  @ApiProperty()
  programActive!: boolean;

  @ApiProperty()
  pointsCurrencyRatio!: string;

  @ApiProperty()
  maxRedeemPercent!: string;

  @ApiProperty()
  currentBalance!: string;

  @ApiProperty()
  lifetimeEarned!: string;

  @ApiProperty()
  lifetimeRedeemed!: string;

  @ApiProperty({ type: [LoyaltyTransactionDto] })
  transactions!: readonly LoyaltyTransactionDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

export class LoyaltyExpireSweepResponseDto {
  @ApiProperty()
  accountsSwept!: number;

  @ApiProperty()
  pointsExpired!: string;
}
