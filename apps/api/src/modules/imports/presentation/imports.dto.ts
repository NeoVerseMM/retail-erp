import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsOptional, IsUUID } from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import type { ImportBatchTypeValue } from "../domain/import-batch.repository.js";

const IMPORT_TYPES: readonly ImportBatchTypeValue[] = [
  "PRODUCTS",
  "OPENING_STOCK",
  "CUSTOMERS",
  "HISTORICAL_INVOICES",
];

export class PreviewImportDto {
  @ApiProperty({ enum: IMPORT_TYPES })
  @IsEnum(["PRODUCTS", "OPENING_STOCK", "CUSTOMERS", "HISTORICAL_INVOICES"])
  importType!: ImportBatchTypeValue;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  attachmentId?: string;
}

export class CommitImportDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  batchId!: string;
}

export class ListImportBatchesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: IMPORT_TYPES })
  @IsOptional()
  @IsEnum(["PRODUCTS", "OPENING_STOCK", "CUSTOMERS", "HISTORICAL_INVOICES"])
  importType?: ImportBatchTypeValue;
}

export class ImportRowErrorDto {
  @ApiProperty()
  rowNumber!: number;

  @ApiProperty()
  field!: string;

  @ApiProperty()
  message!: string;
}

export class ImportBatchResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ enum: IMPORT_TYPES })
  importType!: ImportBatchTypeValue;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  attachmentId!: string | null;

  @ApiProperty()
  filename!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  totalRows!: number;

  @ApiProperty()
  validRows!: number;

  @ApiProperty({ type: [ImportRowErrorDto] })
  errorSummary!: readonly ImportRowErrorDto[];

  @ApiProperty({ type: [Object] })
  previewSample!: readonly unknown[];

  @ApiProperty({ format: "uuid" })
  importedById!: string;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  committedAt!: string | null;
}

export class CommitImportResponseDto {
  @ApiProperty({ type: ImportBatchResponseDto })
  batch!: ImportBatchResponseDto;

  @ApiProperty()
  appliedCount!: number;
}

export class PaginatedImportBatchesResponseDto {
  @ApiProperty({ type: [ImportBatchResponseDto] })
  data!: readonly ImportBatchResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}
