import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import { UsersService } from "../application/users.service.js";
import { AcceptStaffInvitationDto, AcceptStaffInvitationResponseDto } from "./users.dto.js";

@ApiTags("Authentication & Sessions")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("auth/staff")
export class StaffInvitationsAuthController {
  constructor(private readonly usersService: UsersService) {}

  @Post("accept-invitation")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Accept a tenant staff invitation with an authenticated user account",
  })
  @ApiOkResponse({ type: AcceptStaffInvitationResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async acceptInvitation(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: AcceptStaffInvitationDto,
  ): Promise<AcceptStaffInvitationResponseDto> {
    return this.usersService.acceptInvitation(principal, body.token);
  }
}
