import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import type { PrintDocumentTypeValue } from "../domain/print-log.repository.js";

const PRINT_DOCUMENT_TYPES = ["INVOICE", "RECEIPT", "DAILY_CLOSING", "STATEMENT"] as const;
const PAPER_WIDTHS = [58, 80, 210] as const;

export class CreatePrintLogDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ enum: PRINT_DOCUMENT_TYPES })
  @IsIn(PRINT_DOCUMENT_TYPES)
  readonly documentType!: PrintDocumentTypeValue;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly documentId!: string;

  @ApiPropertyOptional({ enum: PAPER_WIDTHS, default: 80 })
  @IsOptional()
  @IsInt()
  @IsIn(PAPER_WIDTHS)
  readonly paperWidthMm?: number;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly reason?: string | null;

  @ApiPropertyOptional({
    description:
      "Optional one-time manager PIN approval token for RECEIPT_REPRINT (can also be passed via X-Approval-Token header).",
    nullable: true,
  })
  @IsOptional()
  @IsString()
  readonly approvalToken?: string | null;
}

export class ListPrintLogsQueryDto {
  @ApiProperty({ enum: PRINT_DOCUMENT_TYPES })
  @IsIn(PRINT_DOCUMENT_TYPES)
  readonly documentType!: PrintDocumentTypeValue;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly documentId!: string;
}

export class PrintLogItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ enum: PRINT_DOCUMENT_TYPES })
  readonly documentType!: PrintDocumentTypeValue;

  @ApiProperty({ format: "uuid" })
  readonly documentId!: string;

  @ApiProperty({ example: 1 })
  readonly printNumber!: number;

  @ApiProperty()
  readonly isReprint!: boolean;

  @ApiProperty({ format: "uuid" })
  readonly printedById!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly printedByName!: string | null;

  @ApiPropertyOptional({ format: "uuid", type: String, nullable: true })
  readonly approvedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly approvedByName!: string | null;

  @ApiProperty({ example: 80 })
  readonly paperWidthMm!: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reason!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly printedAt!: string;
}

export class PrintLogListResponseDto {
  @ApiProperty({ example: 1 })
  readonly printCount!: number;

  @ApiProperty({ type: [PrintLogItemDto] })
  readonly logs!: PrintLogItemDto[];
}
