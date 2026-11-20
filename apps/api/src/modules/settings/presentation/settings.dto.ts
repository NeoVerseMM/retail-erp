import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from "class-validator";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import { ALLOWED_SETTING_KEYS } from "../application/settings.service.js";

export class SettingUpdateItemDto {
  @ApiProperty({ enum: ALLOWED_SETTING_KEYS, example: "finance.currency" })
  @IsIn(ALLOWED_SETTING_KEYS)
  readonly key!: string;

  @ApiProperty({ type: Object, example: { currency: "MMK", scale: 0 } })
  @IsObject()
  readonly value!: Record<string, unknown>;
}

export class UpdateSettingsDto {
  @ApiProperty({ type: [SettingUpdateItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SettingUpdateItemDto)
  readonly settings!: SettingUpdateItemDto[];
}

export class SettingEntryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "finance.currency" })
  readonly key!: string;

  @ApiProperty({ type: Object })
  readonly value!: Record<string, unknown>;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly updatedById!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class TenantSettingsResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "MMK" })
  readonly defaultCurrency!: string;

  @ApiProperty({ example: 0 })
  readonly currencyScale!: number;

  @ApiProperty({ example: "Asia/Yangon" })
  readonly timezone!: string;

  @ApiProperty({ type: [SettingEntryDto] })
  readonly settings!: SettingEntryDto[];
}

export class NumberSequenceDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly branchId!: string | null;

  @ApiProperty({ example: "INVOICE" })
  readonly entityType!: string;

  @ApiProperty({ example: "INV-2026-" })
  readonly prefix!: string;

  @ApiProperty({ example: 1 })
  readonly nextValue!: number;

  @ApiProperty({ enum: ["YEARLY", "NONE"] })
  readonly resetPeriod!: "YEARLY" | "NONE";

  @ApiProperty({ example: "2026" })
  readonly currentPeriodKey!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class UpdateNumberSequenceDto {
  @ApiPropertyOptional({ example: "INV-2026-" })
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(/^[A-Za-z0-9-]{2,20}$/)
  readonly prefix?: string;

  @ApiPropertyOptional({ enum: ["YEARLY", "NONE"] })
  @IsOptional()
  @IsIn(["YEARLY", "NONE"])
  readonly resetPeriod?: "YEARLY" | "NONE";

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly nextValue?: number;
}
