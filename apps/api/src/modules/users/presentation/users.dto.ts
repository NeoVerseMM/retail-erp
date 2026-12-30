import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

const MEMBERSHIP_STATUSES = ["INVITED", "ACTIVE", "SUSPENDED"] as const;
const UPDATABLE_MEMBERSHIP_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
const NAVIGATION_LAYOUTS = ["DRAWER", "TOP_MENU"] as const;
const THEME_MODES = ["LIGHT", "DARK", "SYSTEM"] as const;
const APP_LOCALES = ["EN", "MY"] as const;
const TABLE_DENSITIES = ["COMFORTABLE", "COMPACT"] as const;

export class UserPreferencesDto {
  @ApiProperty({ enum: NAVIGATION_LAYOUTS, example: "DRAWER" })
  readonly navigationLayout!: (typeof NAVIGATION_LAYOUTS)[number];

  @ApiProperty({ enum: THEME_MODES, example: "LIGHT" })
  readonly themeMode!: (typeof THEME_MODES)[number];

  @ApiProperty({ enum: APP_LOCALES, example: "EN" })
  readonly locale!: (typeof APP_LOCALES)[number];

  @ApiProperty({ enum: TABLE_DENSITIES, example: "COMFORTABLE" })
  readonly tableDensity!: (typeof TABLE_DENSITIES)[number];

  @ApiProperty({ example: false })
  readonly sidebarCollapsed!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class UpdateUserPreferencesDto {
  @ApiPropertyOptional({ enum: NAVIGATION_LAYOUTS })
  @IsOptional()
  @IsIn(NAVIGATION_LAYOUTS)
  readonly navigationLayout?: (typeof NAVIGATION_LAYOUTS)[number];

  @ApiPropertyOptional({ enum: THEME_MODES })
  @IsOptional()
  @IsIn(THEME_MODES)
  readonly themeMode?: (typeof THEME_MODES)[number];

  @ApiPropertyOptional({ enum: APP_LOCALES })
  @IsOptional()
  @IsIn(APP_LOCALES)
  readonly locale?: (typeof APP_LOCALES)[number];

  @ApiPropertyOptional({ enum: TABLE_DENSITIES })
  @IsOptional()
  @IsIn(TABLE_DENSITIES)
  readonly tableDensity?: (typeof TABLE_DENSITIES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly sidebarCollapsed?: boolean;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: MEMBERSHIP_STATUSES })
  @IsOptional()
  @IsIn(MEMBERSHIP_STATUSES)
  readonly status?: (typeof MEMBERSHIP_STATUSES)[number];

  @ApiPropertyOptional({ example: "cashier" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  readonly search?: string;
}

export class StaffRoleAssignmentInputDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly roleId!: string;

  @ApiPropertyOptional({
    format: "uuid",
    nullable: true,
    description: "Optional branch restriction; omit or null for tenant-wide role scope",
  })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string | null;
}

export class CreateStaffUserDto {
  @ApiProperty({ example: "cashier1@pilot-electronics.local" })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsEmail()
  @MaxLength(255)
  readonly email!: string;

  @ApiProperty({ example: "Aye Chan" })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly fullName!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: "09251112233" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  readonly password!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly isOwner: boolean = false;

  @ApiProperty({ type: [StaffRoleAssignmentInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StaffRoleAssignmentInputDto)
  readonly roleAssignments!: StaffRoleAssignmentInputDto[];
}

export class UpdateStaffUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isOwner?: boolean;

  @ApiPropertyOptional({ enum: UPDATABLE_MEMBERSHIP_STATUSES })
  @IsOptional()
  @IsIn(UPDATABLE_MEMBERSHIP_STATUSES)
  readonly status?: (typeof UPDATABLE_MEMBERSHIP_STATUSES)[number];

  @ApiPropertyOptional({ type: [StaffRoleAssignmentInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StaffRoleAssignmentInputDto)
  readonly roleAssignments?: StaffRoleAssignmentInputDto[];
}

export class CreateStaffInvitationDto {
  @ApiProperty({ example: "staff@example.com" })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsEmail()
  @MaxLength(255)
  readonly email!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly isOwner: boolean = false;

  @ApiProperty({ type: [StaffRoleAssignmentInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StaffRoleAssignmentInputDto)
  readonly roleAssignments!: StaffRoleAssignmentInputDto[];
}

export class AcceptStaffInvitationDto {
  @ApiProperty({ description: "Single-use invitation token delivered out of band" })
  @IsString()
  @MinLength(20)
  @MaxLength(256)
  readonly token!: string;
}

export class StaffRoleAssignmentItemDto {
  @ApiProperty({ format: "uuid" })
  readonly roleId!: string;

  @ApiProperty({ example: "Cashier" })
  readonly roleName!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly branchId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: "MAIN" })
  readonly branchCode!: string | null;
}

export class StaffMemberItemDto {
  @ApiProperty({ format: "uuid" })
  readonly membershipId!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly userId!: string;

  @ApiProperty({ example: "owner@pilot-electronics.local" })
  readonly email!: string;

  @ApiProperty({ example: "Pilot Shop Owner" })
  readonly fullName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly phone!: string | null;

  @ApiProperty()
  readonly isUserActive!: boolean;

  @ApiProperty()
  readonly isOwner!: boolean;

  @ApiProperty({ enum: MEMBERSHIP_STATUSES })
  readonly status!: string;

  @ApiProperty({ type: [StaffRoleAssignmentItemDto] })
  readonly roleAssignments!: StaffRoleAssignmentItemDto[];

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PaginatedUsersResponseDto {
  @ApiProperty({ type: [StaffMemberItemDto] })
  readonly data!: StaffMemberItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class StaffInvitationResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "staff@example.com" })
  readonly email!: string;

  @ApiProperty()
  readonly isOwner!: boolean;

  @ApiProperty({ enum: ["PENDING", "ACCEPTED", "REVOKED", "EXPIRED"] })
  readonly status!: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";

  @ApiProperty({ format: "date-time" })
  readonly expiresAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ example: "Invitation dispatched." })
  readonly message!: string;
}

export class AcceptStaffInvitationResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly membershipId!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "pilot-electronics" })
  readonly tenantSlug!: string;

  @ApiProperty({ example: "Pilot Electronics & Electrical Shop" })
  readonly tenantName!: string;

  @ApiProperty({ example: "ACTIVE" })
  readonly status!: "ACTIVE";
}

export class UserProfileResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "owner@duwun-star.local" })
  readonly email!: string;

  @ApiProperty({ example: "U Aung Kyaw (Duwun Star Owner)" })
  readonly fullName!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: "09250001001" })
  readonly phone!: string | null;

  @ApiProperty({ enum: ["NONE", "SUPER_ADMIN"], example: "NONE" })
  readonly platformRole!: "NONE" | "SUPER_ADMIN";

  @ApiProperty({ example: true })
  readonly isActive!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class UpdateUserProfileDto {
  @ApiPropertyOptional({ example: "U Aung Kyaw", minLength: 1, maxLength: 160 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  readonly fullName?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 32, example: "09250001001" })
  @IsOptional()
  @ValidateIf((_o, val) => val !== null && val !== undefined)
  @TrimString()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;
}

export class ChangePasswordDto {
  @ApiProperty({ minLength: 1, maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  readonly currentPassword!: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  readonly newPassword!: string;

  @ApiPropertyOptional({
    minLength: 16,
    maxLength: 512,
    description:
      "Active refresh token for native mobile clients (non-cookie) to keep the current mobile session active while revoking other sessions.",
  })
  @IsOptional()
  @IsString()
  @MinLength(16)
  @MaxLength(512)
  readonly currentRefreshToken?: string;
}

export class ChangePasswordResponseDto {
  @ApiProperty({ example: true })
  readonly success!: boolean;

  @ApiProperty({ example: 1 })
  readonly revokedOtherSessionsCount!: number;
}

export class AdminResetStaffPasswordDto {
  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  readonly newPassword!: string;
}

export class AdminResetStaffPasswordResponseDto {
  @ApiProperty({ example: true })
  readonly success!: boolean;

  @ApiProperty({ format: "uuid" })
  readonly membershipId!: string;

  @ApiProperty({ example: 2 })
  readonly revokedSessionsCount!: number;
}

export class SetMyPosPinDto {
  @ApiProperty({ minLength: 1, maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  readonly currentPassword!: string;

  @ApiProperty({ minLength: 6, maxLength: 8, example: "482910" })
  @IsString()
  @Matches(/^\d{6,8}$/, { message: "pin must be 6 to 8 digits." })
  readonly pin!: string;
}

export class AdminSetPosPinDto {
  @ApiProperty({ minLength: 6, maxLength: 8, example: "482910" })
  @IsString()
  @Matches(/^\d{6,8}$/, { message: "pin must be 6 to 8 digits." })
  readonly pin!: string;
}

export class PosPinStatusResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly membershipId!: string;

  @ApiProperty({ format: "date-time" })
  readonly pinSetAt!: string;
}

export class RevokeAllSessionsResponseDto {
  @ApiProperty({ example: true })
  readonly success!: boolean;

  @ApiProperty({ example: 2 })
  readonly revokedSessionsCount!: number;
}

export class UserMfaStatusResponseDto {
  @ApiProperty({ example: false })
  readonly enabled!: boolean;

  @ApiProperty({ example: false })
  readonly required!: boolean;
}

export class EnrollMfaDto {
  @ApiProperty({ minLength: 1, maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  readonly currentPassword!: string;
}

export class EnrollMfaResponseDto {
  @ApiProperty()
  readonly enrollmentToken!: string;

  @ApiProperty({ example: "JBSWY3DPEHPK3PXP" })
  readonly secret!: string;

  @ApiProperty()
  readonly otpauthUrl!: string;

  @ApiProperty({ example: 600 })
  readonly expiresInSeconds!: number;
}

export class ConfirmMfaDto {
  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(2048)
  readonly enrollmentToken!: string;

  @ApiProperty({ example: "123456" })
  @IsString()
  @Matches(/^\d{6}$/, { message: "code must be a 6-digit TOTP code." })
  readonly code!: string;
}

export class DisableMfaDto {
  @ApiProperty({ minLength: 1, maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  readonly currentPassword!: string;

  @ApiProperty({ example: "123456" })
  @IsString()
  @Matches(/^\d{6}$/, { message: "code must be a 6-digit TOTP code." })
  readonly code!: string;
}

export class MfaToggleResponseDto {
  @ApiProperty({ example: true })
  readonly enabled!: boolean;
}
