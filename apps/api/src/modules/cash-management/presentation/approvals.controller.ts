import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { ApprovalsFacade } from "../application/approvals.facade.js";
import {
  ApproverOptionDto,
  CreateManagerApprovalDto,
  ListApproversQueryDto,
  ManagerApprovalResponseDto,
} from "./cash-management.dto.js";

@ApiTags("Manager Approvals")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("approvals")
export class ApprovalsController {
  constructor(private readonly approvalsFacade: ApprovalsFacade) {}

  @Get("approvers")
  @ApiOperation({
    summary:
      "List active staff members with POS PINs who are authorized to approve the given action on a branch",
  })
  @ApiOkResponse({ type: [ApproverOptionDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listEligibleApprovers(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListApproversQueryDto,
  ): Promise<ApproverOptionDto[]> {
    const rows = await this.approvalsFacade.listEligibleApprovers(principal, {
      branchId: query.branchId,
      action: query.action,
    });
    return rows.map((row) => ({ ...row }));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 30, ttl: 60_000 }, identity: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      "Issue a single-use, payload-bound manager approval token verified via manager POS PIN",
  })
  @ApiCreatedResponse({ type: ManagerApprovalResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async createApproval(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateManagerApprovalDto,
  ): Promise<ManagerApprovalResponseDto> {
    return this.approvalsFacade.createApproval(principal, body);
  }
}
