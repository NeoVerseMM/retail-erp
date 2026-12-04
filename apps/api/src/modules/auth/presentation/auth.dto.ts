import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import { PortalPreferencesDto } from "../../customers/presentation/portal-customers.dto.js";
import { UserPreferencesDto } from "../../users/presentation/users.dto.js";

const WORKSPACE_MODES = ["LIVE", "UAT", "DEMO"] as const;

export class StaffLoginDto {
  @ApiPropertyOptional({
    example: "DUWUNSTAR",
    description: "Required for staff ERP login; omitted for platform super-admin login.",
  })
  @ValidateIf((dto: StaffLoginDto) => (dto.surface ?? "staff") !== "platform")
  @IsString()
  @IsNotEmpty({ message: "domainCode is required for staff sign-in." })
  @MaxLength(64)
  readonly domainCode?: string;

  @ApiProperty({ example: "owner@duwun-star.local" })
  @IsEmail()
  @MaxLength(255)
  readonly email!: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  readonly password!: string;

  @ApiPropertyOptional({ enum: ["staff", "platform"], default: "staff" })
  @IsOptional()
  @IsIn(["staff", "platform"])
  readonly surface: "staff" | "platform" = "staff";

  @ApiPropertyOptional({
    example: "123456",
    description:
      "6-digit TOTP authenticator code (mandatory when surface is 'platform', or for Staff accounts with MFA enabled)",
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: "mfaCode must be a 6-digit TOTP code." })
  readonly mfaCode?: string;
}

export class PortalLoginDto {
  @ApiProperty({ example: "DUWUNSTAR" })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(64)
  readonly tenantCode!: string;

  @ApiProperty({ example: "09250000001" })
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  readonly phone!: string;

  @ApiProperty({ example: "246810", minLength: 6, maxLength: 12 })
  @IsString()
  @Matches(/^\d{6,12}$/, { message: "Passcode must be 6 to 12 digits." })
  readonly passcode!: string;
}

export class RefreshTokenRequestDto {
  @ApiPropertyOptional({ description: "Required for mobile/non-cookie clients" })
  @IsOptional()
  @IsString()
  @MinLength(16)
  @MaxLength(512)
  readonly refreshToken?: string;
}

export class AuthUserDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly email!: string | null;

  @ApiProperty({ example: "Pilot Shop Owner" })
  readonly fullName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly phone?: string | null;

  @ApiPropertyOptional({ enum: ["NONE", "SUPER_ADMIN"] })
  readonly platformRole?: "NONE" | "SUPER_ADMIN";
}

export class AuthTenantDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "pilot-electronics" })
  readonly slug!: string;

  @ApiProperty({ example: "PILOT" })
  readonly domainCode!: string;

  @ApiProperty({ example: "Pilot Electronics & Electrical Shop" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: "ဒူဝံကြယ် လျှပ်စစ်နှင့် အိမ်ဆောက်ပစ္စည်း" })
  readonly nameSecondary?: string | null;

  @ApiProperty({ enum: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] })
  readonly status!: string;

  @ApiProperty({ enum: WORKSPACE_MODES, example: "LIVE" })
  readonly workspaceMode!: (typeof WORKSPACE_MODES)[number];

  @ApiPropertyOptional({ type: String, nullable: true, example: "duwun-star" })
  readonly organizationGroupSlug?: string | null;

  @ApiProperty({ example: "MMK" })
  readonly defaultCurrency!: string;

  @ApiProperty({ example: 0 })
  readonly currencyScale!: number;

  @ApiProperty({ example: "Asia/Yangon" })
  readonly timezone!: string;
}

export class AuthCustomerSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "CUST-0001" })
  readonly code!: string;

  @ApiProperty({ example: "U Kyaw Contractor" })
  readonly name!: string;

  @ApiProperty({ example: "09250000001" })
  readonly phone!: string;
}

export class StaffMembershipDto {
  @ApiProperty({ format: "uuid" })
  readonly membershipId!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "pilot-electronics" })
  readonly tenantSlug!: string;

  @ApiProperty({ example: "PILOT" })
  readonly tenantDomainCode!: string;

  @ApiProperty({ example: "Pilot Electronics & Electrical Shop" })
  readonly tenantName!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: "ဒူဝံကြယ် လျှပ်စစ်နှင့် အိမ်ဆောက်ပစ္စည်း" })
  readonly tenantNameSecondary?: string | null;

  @ApiProperty({ enum: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] })
  readonly tenantStatus!: string;

  @ApiProperty({ enum: WORKSPACE_MODES, example: "LIVE" })
  readonly workspaceMode!: (typeof WORKSPACE_MODES)[number];

  @ApiPropertyOptional({ type: String, nullable: true, example: "duwun-star" })
  readonly organizationGroupSlug?: string | null;

  @ApiProperty({ example: "MMK" })
  readonly defaultCurrency!: string;

  @ApiProperty({ example: 0 })
  readonly currencyScale!: number;

  @ApiProperty({ example: "Asia/Yangon" })
  readonly timezone!: string;

  @ApiProperty()
  readonly isOwner!: boolean;

  @ApiProperty({ enum: ["INVITED", "ACTIVE", "SUSPENDED"] })
  readonly status!: string;
}

export class AuthSessionResponseDto {
  @ApiProperty()
  readonly accessToken!: string;

  @ApiPropertyOptional({
    description: "Returned only for Customer Portal clients",
  })
  readonly refreshToken?: string;

  @ApiProperty({ example: 900 })
  readonly expiresInSeconds!: number;

  @ApiProperty({ enum: ["retail-erp:staff", "retail-erp:portal", "retail-erp:platform"] })
  readonly audience!: string;

  @ApiProperty({ enum: ["STAFF", "CUSTOMER", "PLATFORM"] })
  readonly actorType!: string;

  @ApiProperty({ type: AuthUserDto })
  readonly user!: AuthUserDto;

  @ApiPropertyOptional({ type: AuthTenantDto, nullable: true })
  readonly tenant!: AuthTenantDto | null;

  @ApiPropertyOptional({ type: AuthCustomerSummaryDto, nullable: true })
  readonly customer!: AuthCustomerSummaryDto | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly branchId?: string;

  @ApiPropertyOptional({ type: [String] })
  readonly allowedBranchIds?: string[];

  @ApiPropertyOptional({ example: "5.00" })
  readonly maxDiscountPercent?: string;

  @ApiPropertyOptional({ enum: ["PASSWORD", "POS_PIN"] })
  readonly sessionKind?: "PASSWORD" | "POS_PIN";

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly terminalId?: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly cashDrawerId?: string | null;

  @ApiProperty({ type: [StaffMembershipDto] })
  readonly memberships!: StaffMembershipDto[];

  @ApiProperty({ type: [String] })
  readonly permissions!: string[];

  @ApiPropertyOptional({ type: () => UserPreferencesDto, nullable: true })
  readonly preferences?: UserPreferencesDto | null;

  @ApiPropertyOptional({ type: () => PortalPreferencesDto, nullable: true })
  readonly portalPreferences?: PortalPreferencesDto | null;
}

export class AuthMeResponseDto {
  @ApiProperty({ enum: ["STAFF", "CUSTOMER", "PLATFORM"] })
  readonly actorType!: string;

  @ApiProperty({ enum: ["retail-erp:staff", "retail-erp:portal", "retail-erp:platform"] })
  readonly audience!: string;

  @ApiProperty({ type: AuthUserDto })
  readonly user!: AuthUserDto;

  @ApiPropertyOptional({ type: AuthTenantDto, nullable: true })
  readonly tenant!: AuthTenantDto | null;

  @ApiPropertyOptional({ type: AuthCustomerSummaryDto, nullable: true })
  readonly customer!: AuthCustomerSummaryDto | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly branchId?: string;

  @ApiPropertyOptional({ type: [String] })
  readonly allowedBranchIds?: string[];

  @ApiPropertyOptional({ example: "5.00" })
  readonly maxDiscountPercent?: string;

  @ApiPropertyOptional({ enum: ["PASSWORD", "POS_PIN"] })
  readonly sessionKind?: "PASSWORD" | "POS_PIN";

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly terminalId?: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly cashDrawerId?: string | null;

  @ApiProperty({ type: [StaffMembershipDto] })
  readonly memberships!: StaffMembershipDto[];

  @ApiProperty({ type: [String] })
  readonly permissions!: string[];

  @ApiPropertyOptional({ type: () => UserPreferencesDto, nullable: true })
  readonly preferences?: UserPreferencesDto | null;

  @ApiPropertyOptional({ type: () => PortalPreferencesDto, nullable: true })
  readonly portalPreferences?: PortalPreferencesDto | null;
}

export class StaffPinRosterRequestDto {
  @ApiProperty({ example: "DUWUNSTAR" })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  readonly domainCode!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly terminalId!: string;

  @ApiPropertyOptional({
    minLength: 16,
    maxLength: 512,
    description:
      "Optional when the bound HttpOnly terminal device cookie is already present on the browser.",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(16)
  @MaxLength(512)
  readonly deviceToken?: string;
}

export class PinRosterMemberDto {
  @ApiProperty({ format: "uuid" })
  readonly membershipId!: string;

  @ApiProperty({ format: "uuid" })
  readonly userId!: string;

  @ApiProperty({ example: "Senior Cashier" })
  readonly displayName!: string;
}

export class StaffPinLoginDto extends StaffPinRosterRequestDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly membershipId!: string;

  @ApiProperty({ minLength: 6, maxLength: 8, example: "482910" })
  @IsString()
  @Matches(/^\d{6,8}$/, { message: "pin must be 6 to 8 digits." })
  readonly pin!: string;
}

export class TerminalUnbindResponseDto {
  @ApiProperty({ example: true })
  readonly success!: boolean;
}
