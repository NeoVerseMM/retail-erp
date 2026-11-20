import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";

export class ListAuditLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "BRANCH" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly entityType?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly entityId?: string;

  @ApiPropertyOptional({ example: "BRANCH_CREATED" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly action?: string;
}

export class AuditLogItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly actorId!: string;

  @ApiProperty({ enum: ["STAFF", "CUSTOMER", "SYSTEM", "AUTH_LOOKUP"] })
  readonly actorType!: string;

  @ApiProperty({ example: "BRANCH_CREATED" })
  readonly action!: string;

  @ApiProperty({ example: "BRANCH" })
  readonly entityType!: string;

  @ApiProperty({ format: "uuid" })
  readonly entityId!: string;

  @ApiPropertyOptional({ type: Object, nullable: true })
  readonly oldValues!: Record<string, unknown> | null;

  @ApiPropertyOptional({ type: Object, nullable: true })
  readonly newValues!: Record<string, unknown> | null;

  @ApiProperty({ example: "req-123" })
  readonly requestId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly ipAddress!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class PaginatedAuditLogsResponseDto {
  @ApiProperty({ type: [AuditLogItemDto] })
  readonly data!: AuditLogItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
