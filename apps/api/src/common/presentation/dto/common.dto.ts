import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, Max, Min } from "class-validator";

export class ApiErrorDetailDto {
  @ApiPropertyOptional({ example: "email" })
  readonly field?: string;

  @ApiProperty({ example: "email must be an email" })
  readonly message!: string;

  @ApiPropertyOptional({ example: "isEmail" })
  readonly code?: string;
}

@ApiSchema({ name: "ApiErrorEnvelope" })
export class ApiErrorResponseDto {
  @ApiProperty({ example: 400 })
  readonly statusCode!: number;

  @ApiProperty({ example: "VALIDATION_ERROR" })
  readonly code!: string;

  @ApiProperty({ example: "Request validation failed." })
  readonly message!: string;

  @ApiProperty({ example: "8a5e03f1-7bc0-4bb5-896e-58c24f88f4c1" })
  readonly requestId!: string;

  @ApiProperty({ format: "date-time" })
  readonly timestamp!: string;

  @ApiProperty({ example: "/api/v1/branches" })
  readonly path!: string;

  @ApiPropertyOptional({ type: [ApiErrorDetailDto] })
  readonly details?: ApiErrorDetailDto[];
}

export class PaginationMetaDto {
  @ApiProperty({ example: 1 })
  readonly page!: number;

  @ApiProperty({ example: 20 })
  readonly limit!: number;

  @ApiProperty({ example: 1 })
  readonly totalItems!: number;

  @ApiProperty({ example: 1 })
  readonly totalPages!: number;

  @ApiProperty({ example: false })
  readonly hasNextPage!: boolean;

  @ApiProperty({ example: false })
  readonly hasPreviousPage!: boolean;

  @ApiPropertyOptional({
    format: "date-time",
    description:
      "Server-authoritative UTC ISO timestamp captured at query start for incremental delta sync cursors.",
  })
  readonly serverTime?: string;
}

export class PaginationQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  readonly limit: number = 20;

  @ApiPropertyOptional({ enum: ["asc", "desc"], default: "desc" })
  @IsOptional()
  @IsIn(["asc", "desc"])
  readonly sortOrder: "asc" | "desc" = "desc";
}
