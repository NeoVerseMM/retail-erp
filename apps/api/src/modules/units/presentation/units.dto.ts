import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

export class CreateUnitDto {
  @ApiProperty({ example: "MTR", description: "Short uppercase unit code" })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Unit code may only contain letters, digits, underscores, and hyphens.",
  })
  readonly code!: string;

  @ApiProperty({ example: "Meter" })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  readonly nameSecondary?: string | null;

  @ApiProperty({ example: true })
  @IsBoolean()
  readonly allowsDecimal!: boolean;
}

export class UpdateUnitDto {
  @ApiPropertyOptional({ example: "MTR" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Unit code may only contain letters, digits, underscores, and hyphens.",
  })
  readonly code?: string;

  @ApiPropertyOptional({ example: "Meter" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  readonly name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  readonly allowsDecimal?: boolean;
}

export class UnitItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "PCS" })
  readonly code!: string;

  @ApiProperty({ example: "Piece" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiProperty()
  readonly allowsDecimal!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}
