import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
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
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import { PosAccessFacade } from "../../cash-management/application/pos-access.facade.js";
import { UsersService } from "../application/users.service.js";
import type {
  StaffInvitationSummaryRecord,
  TenantStaffMemberRecord,
} from "../domain/users.repository.js";
import {
  AdminResetStaffPasswordDto,
  AdminResetStaffPasswordResponseDto,
  AdminSetPosPinDto,
  CreateStaffInvitationDto,
  CreateStaffUserDto,
  ListUsersQueryDto,
  PaginatedUsersResponseDto,
  PosPinStatusResponseDto,
  StaffInvitationResponseDto,
  StaffMemberItemDto,
  UpdateStaffUserDto,
} from "./users.dto.js";

function toMemberDto(member: TenantStaffMemberRecord): StaffMemberItemDto {
  // Never leak global platform profile attributes while an invitation is still unaccepted.
  const isInvited = member.status === "INVITED";
  return {
    membershipId: member.membershipId,
    tenantId: member.tenantId,
    userId: member.userId,
    email: member.email,
    fullName: isInvited ? "Pending Invitation" : member.fullName,
    phone: isInvited ? null : member.phone,
    isUserActive: isInvited ? false : member.isUserActive,
    isOwner: member.isOwner,
    status: member.status,
    roleAssignments: [...member.roleAssignments],
    createdAt: member.createdAt.toISOString(),
    updatedAt: member.updatedAt.toISOString(),
  };
}

function toInvitationDto(inv: StaffInvitationSummaryRecord): StaffInvitationResponseDto {
  const status: StaffInvitationResponseDto["status"] = inv.acceptedAt
    ? "ACCEPTED"
    : inv.revokedAt
      ? "REVOKED"
      : inv.expiresAt.getTime() <= Date.now()
        ? "EXPIRED"
        : "PENDING";

  return {
    id: inv.id,
    email: inv.email,
    isOwner: inv.isOwner,
    status,
    expiresAt: inv.expiresAt.toISOString(),
    createdAt: inv.createdAt.toISOString(),
    message: "Invitation dispatched.",
  };
}

@ApiTags("Staff Users")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly posAccessFacade: PosAccessFacade,
  ) {}

  @Get()
  @RequirePermissions("users.read")
  @ApiOperation({ summary: "List tenant staff memberships and role assignments" })
  @ApiOkResponse({ type: PaginatedUsersResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listUsers(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListUsersQueryDto,
  ): Promise<PaginatedUsersResponseDto> {
    const result = await this.usersService.listUsers(principal, {
      status: query.status,
      search: query.search,
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
    });
    return {
      data: result.data.map(toMemberDto),
      meta: result.meta,
    };
  }

  @Post()
  @RequirePermissions("users.write")
  @Throttle({ default: { limit: 30, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: "Create and onboard a brand-new staff user for the active tenant" })
  @ApiCreatedResponse({ type: StaffMemberItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async addUser(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateStaffUserDto,
  ): Promise<StaffMemberItemDto> {
    const created = await this.usersService.addUser(principal, body);
    return toMemberDto(created);
  }

  @Get("invitations")
  @RequirePermissions("users.read")
  @ApiOperation({ summary: "List pending and historical tenant staff invitations" })
  @ApiOkResponse({ type: [StaffInvitationResponseDto] })
  async listInvitations(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<StaffInvitationResponseDto[]> {
    const items = await this.usersService.listInvitations(principal);
    return items.map(toInvitationDto);
  }

  @Post("invitations")
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermissions("users.write")
  @ApiOperation({
    summary: "Dispatch a single-use consent-based invitation for a user to join this tenant",
  })
  @ApiAcceptedResponse({ type: StaffInvitationResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async createInvitation(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateStaffInvitationDto,
  ): Promise<StaffInvitationResponseDto> {
    const created = await this.usersService.inviteUser(principal, body);
    return toInvitationDto(created);
  }

  @Patch(":membershipId")
  @RequirePermissions("users.write")
  @ApiOperation({ summary: "Update staff membership status, owner flag, or role assignments" })
  @ApiOkResponse({ type: StaffMemberItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async updateUser(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("membershipId", ParseUUIDPipe) membershipId: string,
    @Body() body: UpdateStaffUserDto,
  ): Promise<StaffMemberItemDto> {
    const updated = await this.usersService.updateUser(principal, membershipId, body);
    return toMemberDto(updated);
  }

  @Put(":membershipId/password")
  @RequirePermissions("users.write")
  @Throttle({ default: { limit: 15, ttl: 60_000 }, identity: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      "Reset a staff member's login password, clear lockout, and revoke all active sessions (Owner/Admin recovery)",
  })
  @ApiOkResponse({ type: AdminResetStaffPasswordResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async adminResetStaffPassword(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("membershipId", ParseUUIDPipe) membershipId: string,
    @Body() body: AdminResetStaffPasswordDto,
  ): Promise<AdminResetStaffPasswordResponseDto> {
    return this.usersService.adminResetStaffPassword(principal, membershipId, body.newPassword);
  }

  @Put(":membershipId/pos-pin")
  @RequirePermissions("users.write")
  @Throttle({ default: { limit: 20, ttl: 60_000 }, identity: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Set or reset a staff member's POS PIN and clear PIN lockout" })
  @ApiOkResponse({ type: PosPinStatusResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async adminSetStaffPosPin(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("membershipId", ParseUUIDPipe) membershipId: string,
    @Body() body: AdminSetPosPinDto,
  ): Promise<PosPinStatusResponseDto> {
    return this.posAccessFacade.adminSetStaffPosPin(principal, membershipId, body.pin);
  }

  @Delete(":membershipId/pos-pin")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions("users.write")
  @ApiOperation({ summary: "Disable a staff member's POS PIN credential" })
  @ApiNoContentResponse({ description: "POS PIN disabled" })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async adminDisableStaffPosPin(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("membershipId", ParseUUIDPipe) membershipId: string,
  ): Promise<void> {
    await this.posAccessFacade.adminDisableStaffPosPin(principal, membershipId);
  }
}
