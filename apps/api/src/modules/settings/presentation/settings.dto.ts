import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import { ALLOWED_SETTING_KEYS } from "../application/settings.service.js";
import {
  CONFIGURABLE_PAYMENT_METHODS,
  type ConfigurablePaymentMethodCode,
  PAYMENT_METHOD_LABEL_MAX_LENGTH,
} from "../domain/payment-methods-config.js";
import { SHOP_PROFILE_MAX_LENGTHS } from "../domain/shop-profile.js";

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

  @ApiProperty({ example: 2, minimum: 0, maximum: 4 })
  readonly quantityScale!: number;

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

const WORKSPACE_MODES = ["LIVE", "UAT", "DEMO"] as const;

export class ShopProfileResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "duwun-star" })
  readonly slug!: string;

  @ApiProperty({ example: "Duwun Star" })
  readonly name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: "ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်",
  })
  readonly nameSecondary!: string | null;

  @ApiProperty({ enum: WORKSPACE_MODES, example: "LIVE" })
  readonly workspaceMode!: (typeof WORKSPACE_MODES)[number];

  @ApiProperty({ example: "MMK" })
  readonly defaultCurrency!: string;

  @ApiProperty({ example: 0 })
  readonly currencyScale!: number;

  @ApiProperty({ example: 2, minimum: 0, maximum: 4 })
  readonly quantityScale!: number;

  @ApiProperty({ example: "Asia/Yangon" })
  readonly timezone!: string;

  @ApiProperty({ example: "ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်" })
  readonly tagline!: string;

  @ApiProperty({ example: "09250001000" })
  readonly phone!: string;

  @ApiProperty({ example: "sales@duwun-star.local" })
  readonly email!: string;

  @ApiProperty({ example: "No. 42, Electrical Market Road, Yangon" })
  readonly address!: string;

  @ApiProperty({ example: "" })
  readonly taxId!: string;

  @ApiProperty({ example: "facebook.com/DuwunStarElectrical" })
  readonly facebookPage!: string;

  @ApiProperty({ example: "09250001000" })
  readonly kbzPayPhone!: string;

  @ApiProperty({ example: "Duwun Star Electrical" })
  readonly kbzPayName!: string;

  @ApiProperty({ example: "09250001000" })
  readonly wavePayPhone!: string;

  @ApiProperty({ example: "Duwun Star Electrical" })
  readonly wavePayName!: string;

  @ApiProperty({ example: "Genuine Electrical Supplies" })
  readonly receiptHeaderNote!: string;

  @ApiProperty({ example: "Thank you for shopping with Duwun Star!" })
  readonly receiptFooterNote!: string;

  @ApiProperty({ example: "" })
  readonly logoUrl!: string;

  @ApiProperty({ type: () => [PaymentMethodSettingDto] })
  readonly paymentMethods!: PaymentMethodSettingDto[];

  @ApiPropertyOptional({ type: () => ShopSubscriptionNoticeDto, nullable: true })
  readonly subscriptionNotice?: ShopSubscriptionNoticeDto | null;
}

export class ShopSubscriptionNoticeDto {
  @ApiProperty({ enum: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] })
  readonly status!: string;

  @ApiProperty({ example: "Starter Retail Plan" })
  readonly planName!: string;

  @ApiProperty({ enum: ["MONTHLY", "ANNUAL"] })
  readonly billingCycle!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly endsAt!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  readonly daysUntilExpiry!: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  readonly graceDaysRemaining!: number | null;

  @ApiProperty({ enum: ["NONE", "EXPIRING_SOON", "PAST_DUE", "SUSPENDED"] })
  readonly warningLevel!: string;

  @ApiProperty({ example: 1 })
  readonly openInvoicesCount!: number;
}

export class PaymentMethodSettingDto {
  @ApiProperty({ enum: CONFIGURABLE_PAYMENT_METHODS, example: "BANK_TRANSFER" })
  readonly method!: ConfigurablePaymentMethodCode;

  @ApiProperty({ example: true })
  readonly enabled!: boolean;

  @ApiProperty({ example: "" })
  readonly label!: string;
}

export class UpdatePaymentMethodItemDto {
  @ApiProperty({ enum: CONFIGURABLE_PAYMENT_METHODS, example: "BANK_TRANSFER" })
  @IsIn(CONFIGURABLE_PAYMENT_METHODS)
  readonly method!: ConfigurablePaymentMethodCode;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  readonly enabled?: boolean;

  @ApiPropertyOptional({ example: "AYA Pay", maxLength: PAYMENT_METHOD_LABEL_MAX_LENGTH })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(PAYMENT_METHOD_LABEL_MAX_LENGTH)
  readonly label?: string;
}

export class UpdateShopProfileDto {
  @ApiPropertyOptional({ example: "Duwun Star", minLength: 1, maxLength: 160 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  readonly name?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 160,
    example: "ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်",
  })
  @IsOptional()
  @ValidateIf((_o, val) => val !== null && val !== undefined)
  @TrimString()
  @IsString()
  @MaxLength(160)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ example: "Asia/Yangon", maxLength: 64 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  readonly timezone?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.tagline })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.tagline)
  readonly tagline?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.phone })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.phone)
  readonly phone?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.email })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.email)
  readonly email?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.address })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.address)
  readonly address?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.taxId })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.taxId)
  readonly taxId?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.facebookPage })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.facebookPage)
  readonly facebookPage?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.kbzPayPhone })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.kbzPayPhone)
  readonly kbzPayPhone?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.kbzPayName })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.kbzPayName)
  readonly kbzPayName?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.wavePayPhone })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.wavePayPhone)
  readonly wavePayPhone?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.wavePayName })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.wavePayName)
  readonly wavePayName?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.receiptHeaderNote })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.receiptHeaderNote)
  readonly receiptHeaderNote?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly receiptFooterNote?: string;

  @ApiPropertyOptional({ maxLength: SHOP_PROFILE_MAX_LENGTHS.logoUrl })
  @IsOptional()
  @IsString()
  @MaxLength(SHOP_PROFILE_MAX_LENGTHS.logoUrl)
  readonly logoUrl?: string;

  @ApiPropertyOptional({ type: () => [UpdatePaymentMethodItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CONFIGURABLE_PAYMENT_METHODS.length)
  @ValidateNested({ each: true })
  @Type(() => UpdatePaymentMethodItemDto)
  readonly paymentMethods?: UpdatePaymentMethodItemDto[];
}
