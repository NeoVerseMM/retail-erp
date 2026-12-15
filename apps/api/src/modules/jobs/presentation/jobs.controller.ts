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
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { JobsService } from "../application/jobs.service.js";
import {
  BackgroundJobResponseDto,
  CreateBackgroundJobDto,
  ListBackgroundJobsQueryDto,
  PaginatedBackgroundJobsResponseDto,
} from "./jobs.dto.js";

@ApiTags("Background Jobs")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("jobs")
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      "Enqueue a tenant-scoped asynchronous background job (REPORT_EXPORT, IMPORT_COMMIT, or LOYALTY_EXPIRY_SWEEP)",
  })
  @ApiAcceptedResponse({ type: BackgroundJobResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ApiErrorResponseDto })
  async enqueueJob(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() dto: CreateBackgroundJobDto,
  ): Promise<BackgroundJobResponseDto> {
    return this.jobsService.enqueueJob(principal, {
      jobType: dto.jobType,
      payload: dto.payload ? ({ ...dto.payload } as Readonly<Record<string, unknown>>) : undefined,
    });
  }

  @Get()
  @ApiOperation({ summary: "List paginated background jobs owned by the active tenant" })
  @ApiOkResponse({ type: PaginatedBackgroundJobsResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listJobs(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListBackgroundJobsQueryDto,
  ): Promise<PaginatedBackgroundJobsResponseDto> {
    return this.jobsService.listJobs(principal, {
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
      status: query.status,
      jobType: query.jobType,
    });
  }

  @Get(":id")
  @ApiOperation({ summary: "Get status and result of a tenant-owned background job" })
  @ApiOkResponse({ type: BackgroundJobResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getJob(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BackgroundJobResponseDto> {
    return this.jobsService.getJob(principal, id);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Cancel a QUEUED tenant-owned background job" })
  @ApiOkResponse({ type: BackgroundJobResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async cancelJob(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BackgroundJobResponseDto> {
    return this.jobsService.cancelJob(principal, id);
  }
}
