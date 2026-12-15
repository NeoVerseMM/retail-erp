import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/shared-utils";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { extractRequiredIdempotencyKey } from "../../../common/presentation/idempotency.helper.js";
import { ImportsService } from "../application/imports.service.js";
import { MAX_IMPORT_FILE_BYTES } from "../domain/spreadsheet-parser.js";
import {
  CommitImportDto,
  CommitImportResponseDto,
  ImportBatchResponseDto,
  ListImportBatchesQueryDto,
  PaginatedImportBatchesResponseDto,
  PreviewImportDto,
} from "./imports.dto.js";

@ApiTags("Imports")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("imports/excel")
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Post("preview")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor("file", {
      limits: {
        fileSize: MAX_IMPORT_FILE_BYTES,
        files: 1,
      },
    }),
  )
  @ApiOperation({
    summary:
      "Parse and validate a .xlsx or UTF-8 .csv spreadsheet (via verified attachmentId or direct multipart file) and create a PREVIEWED import batch",
  })
  @ApiCreatedResponse({ type: ImportBatchResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async preview(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() dto: PreviewImportDto,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<ImportBatchResponseDto> {
    return this.importsService.previewImport(principal, {
      importType: dto.importType,
      attachmentId: dto.attachmentId,
      ...(file
        ? {
            uploadedFile: {
              filename: file.originalname,
              mimeType: file.mimetype,
              buffer: file.buffer,
            },
          }
        : {}),
    });
  }

  @Post("commit")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true })
  @ApiOperation({
    summary: "Atomically commit a validated import batch inside a single UnitOfWork transaction",
  })
  @ApiOkResponse({ type: CommitImportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async commit(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: CommitImportDto,
  ): Promise<CommitImportResponseDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.importsService.commitImport(principal, idempotencyKey, dto.batchId);
    if (result.replayed) {
      res.status(result.statusCode);
    }
    return result.data;
  }

  @Get()
  @RequirePermissions("settings.read")
  @ApiOperation({ summary: "List tenant Excel/CSV import batches" })
  @ApiOkResponse({ type: PaginatedImportBatchesResponseDto })
  async listBatches(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListImportBatchesQueryDto,
  ): Promise<PaginatedImportBatchesResponseDto> {
    return this.importsService.listBatches(principal, {
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      importType: query.importType,
    });
  }

  @Get(":batchId")
  @RequirePermissions("settings.read")
  @ApiOperation({ summary: "Get detailed import batch status and validation errors" })
  @ApiOkResponse({ type: ImportBatchResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getBatch(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("batchId", ParseUUIDPipe) batchId: string,
  ): Promise<ImportBatchResponseDto> {
    return this.importsService.getBatch(principal, batchId);
  }
}
