import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

export class ListCategoriesQueryDto {
  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly includeArchived: boolean = false;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}

export class CreateCategoryDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly parentId?: string | null;

  @ApiProperty({ example: "Wires & Cables" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly nameSecondary?: string | null;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly parentId?: string | null;

  @ApiPropertyOptional({ example: "Electrical Cables" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class CategoryItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly parentId!: string | null;

  @ApiProperty({ example: "Wires & Cables" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly archivedAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}
