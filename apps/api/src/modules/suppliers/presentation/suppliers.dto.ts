import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

export class ListSuppliersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "Yangon" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly includeArchived: boolean = false;
}

export class CreateSupplierDto {
  @ApiProperty({ example: "SUP-0001" })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Supplier code may only contain letters, digits, underscores, and hyphens.",
  })
  readonly code!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ example: "+959421000001", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;

  @ApiPropertyOptional({ example: "orders@yew.example.com", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsEmail()
  @MaxLength(255)
  readonly email?: string | null;

  @ApiPropertyOptional({ example: "Mingalar Taungnyunt Township, Yangon", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly address?: string | null;

  @ApiPropertyOptional({ example: 14, default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  readonly paymentTermsDays?: number;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ example: "SUP-0001" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Supplier code may only contain letters, digits, underscores, and hyphens.",
  })
  readonly code?: string;

  @ApiPropertyOptional({ example: "Yangon Electrical Wholesale Co., Ltd." })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ example: "+959421000001", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;

  @ApiPropertyOptional({ example: "orders@yew.example.com", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsEmail()
  @MaxLength(255)
  readonly email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly address?: string | null;

  @ApiPropertyOptional({ example: 30, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  readonly paymentTermsDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class SupplierItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "SUP-0001" })
  readonly code!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiPropertyOptional({ example: "+959421000001", nullable: true })
  readonly phone!: string | null;

  @ApiPropertyOptional({ example: "orders@yew.example.com", nullable: true })
  readonly email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly address!: string | null;

  @ApiProperty({ example: 14 })
  readonly paymentTermsDays!: number;

  @ApiProperty({ example: "45000.0000" })
  readonly outstandingApBalance!: string;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly archivedAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PaginatedSuppliersResponseDto {
  @ApiProperty({ type: [SupplierItemDto] })
  readonly data!: SupplierItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
