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
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";

const MEMBERSHIP_STATUSES = ["INVITED", "ACTIVE", "SUSPENDED"] as const;
const UPDATABLE_MEMBERSHIP_STATUSES = ["ACTIVE", "SUSPENDED"] as const;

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
