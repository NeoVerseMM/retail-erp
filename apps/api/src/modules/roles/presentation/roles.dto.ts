import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

export class CreateRoleDto {
  @ApiProperty({ example: "Senior Cashier" })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly description?: string | null;

  @ApiProperty({ example: "10.00" })
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: "maxDiscountPercent must be a non-negative decimal with up to 2 decimal places.",
  })
  readonly maxDiscountPercent!: string;

  @ApiProperty({ type: [String], example: ["sales.create", "invoices.read"] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  readonly permissionCodes!: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ example: "Shift Lead" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  readonly name?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly description?: string | null;

  @ApiPropertyOptional({ example: "15.00" })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: "maxDiscountPercent must be a non-negative decimal with up to 2 decimal places.",
  })
  readonly maxDiscountPercent?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  readonly permissionCodes?: string[];
}

export class RoleItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "Owner" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly description!: string | null;

  @ApiProperty({ example: "100.00" })
  readonly maxDiscountPercent!: string;

  @ApiProperty()
  readonly isSystem!: boolean;

  @ApiProperty({ type: [String] })
  readonly permissionCodes!: string[];

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}
