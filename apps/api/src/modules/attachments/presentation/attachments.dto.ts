import { ApiProperty } from "@nestjs/swagger";
import { IsEnum, IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength } from "class-validator";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import {
  type AttachmentPurposeValue,
  MAX_ATTACHMENT_BYTES,
} from "../domain/attachment-validator.js";

const ATTACHMENT_PURPOSES: readonly AttachmentPurposeValue[] = [
  "IMPORT",
  "EXPENSE",
  "RECEIPT",
  "PRODUCT",
];

export class PresignAttachmentDto {
  @ApiProperty({ enum: ATTACHMENT_PURPOSES })
  @IsEnum(["IMPORT", "EXPENSE", "RECEIPT", "PRODUCT"])
  purpose!: AttachmentPurposeValue;

  @ApiProperty({ maxLength: 255 })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  filename!: string;

  @ApiProperty({ maxLength: 128 })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(128)
  mimeType!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_ATTACHMENT_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_ATTACHMENT_BYTES)
  byteSize!: number;
}

export class ConfirmAttachmentDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  attachmentId!: string;
}

export class AttachmentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  filename!: string;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty()
  byteSize!: number;

  @ApiProperty({ enum: ATTACHMENT_PURPOSES })
  purpose!: AttachmentPurposeValue;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  createdAt!: string;
}

export class PresignedUploadInstructionsDto {
  @ApiProperty({ enum: ["POST", "PUT"] })
  method!: "POST" | "PUT";

  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty({ type: "object", additionalProperties: { type: "string" } })
  fields!: Record<string, string>;

  @ApiProperty({ type: "object", additionalProperties: { type: "string" } })
  headers!: Record<string, string>;

  @ApiProperty()
  expiresAt!: string;
}

export class PresignAttachmentResponseDto {
  @ApiProperty({ type: AttachmentResponseDto })
  attachment!: AttachmentResponseDto;

  @ApiProperty({ type: PresignedUploadInstructionsDto })
  upload!: PresignedUploadInstructionsDto;
}

export class DownloadAttachmentResponseDto {
  @ApiProperty({ type: AttachmentResponseDto })
  attachment!: AttachmentResponseDto;

  @ApiProperty()
  downloadUrl!: string;

  @ApiProperty()
  expiresAt!: string;
}
