import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiExcludeEndpoint,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  Public,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { AttachmentsService } from "../application/attachments.service.js";
import { STORAGE_PORT, type StoragePort } from "../application/storage.port.js";
import {
  buildAttachmentContentDisposition,
  MAX_ATTACHMENT_BYTES,
} from "../domain/attachment-validator.js";
import { LocalStorageAdapter } from "../infrastructure/local-storage.adapter.js";
import {
  AttachmentResponseDto,
  ConfirmAttachmentDto,
  DownloadAttachmentResponseDto,
  PresignAttachmentDto,
  PresignAttachmentResponseDto,
} from "./attachments.dto.js";

@ApiTags("Attachments")
@ApiBearerAuth()
@Controller("attachments")
export class AttachmentsController {
  constructor(
    private readonly attachmentsService: AttachmentsService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  @Post("presign")
  @RequireAudience("STAFF")
  @ApiOperation({ summary: "Create a tenant-scoped presigned upload policy for attachments" })
  @ApiCreatedResponse({ type: PresignAttachmentResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async presign(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() dto: PresignAttachmentDto,
  ): Promise<PresignAttachmentResponseDto> {
    return this.attachmentsService.presignUpload(principal, dto);
  }

  @Post("confirm")
  @RequireAudience("STAFF")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Verify uploaded object size & magic bytes and mark VERIFIED" })
  @ApiOkResponse({ type: AttachmentResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async confirm(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() dto: ConfirmAttachmentDto,
  ): Promise<AttachmentResponseDto> {
    return this.attachmentsService.confirmUpload(principal, dto.attachmentId);
  }

  @Post("local/upload")
  @Public()
  @ApiExcludeEndpoint()
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: {
        fileSize: MAX_ATTACHMENT_BYTES,
        files: 1,
      },
    }),
  )
  async uploadLocalSigned(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body("token") token: string | undefined,
    @Body("Content-Type") formContentType?: string,
  ): Promise<void> {
    if (!(this.storage instanceof LocalStorageAdapter)) {
      throw new NotFoundException("Local storage endpoint is disabled.");
    }
    if (!token || !file) {
      throw new BadRequestException({
        code: "INVALID_UPLOAD_REQUEST",
        message: "Signed upload token and file payload are required.",
      });
    }

    await this.storage.handleSignedUpload({
      token,
      contentType: formContentType ?? file.mimetype,
      body: file.buffer,
    });
  }

  @Get("local/download")
  @Public()
  @ApiExcludeEndpoint()
  async downloadLocalSigned(
    @Query("token") token: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (!(this.storage instanceof LocalStorageAdapter)) {
      throw new NotFoundException("Local storage endpoint is disabled.");
    }
    if (!token) {
      throw new BadRequestException({
        code: "INVALID_DOWNLOAD_TOKEN",
        message: "Signed download token is required.",
      });
    }

    const result = await this.storage.handleSignedDownload(token);
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader("Content-Disposition", buildAttachmentContentDisposition(result.filename));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.status(HttpStatus.OK).send(result.buffer);
  }

  @Get(":id/download")
  @RequireAudience("STAFF")
  @ApiOperation({
    summary: "Get short-lived signed download URL with Content-Disposition: attachment",
  })
  @ApiOkResponse({ type: DownloadAttachmentResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getDownloadUrl(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<DownloadAttachmentResponseDto> {
    return this.attachmentsService.getDownloadUrl(principal, id);
  }
}
