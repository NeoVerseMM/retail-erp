import { Module } from "@nestjs/common";
import { PasswordHasherService } from "../../common/infrastructure/security/password-hasher.service.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { INVITATION_DELIVERY_PORT } from "./application/invitation-delivery.port.js";
import { UsersService } from "./application/users.service.js";
import { USERS_REPOSITORY_PORT } from "./domain/users.repository.js";
import { InMemoryInvitationDeliveryAdapter } from "./infrastructure/in-memory-invitation-delivery.adapter.js";
import { PrismaUsersRepository } from "./infrastructure/prisma-users.repository.js";
import { StaffInvitationsAuthController } from "./presentation/staff-invitations-auth.controller.js";
import { UserPreferencesController } from "./presentation/user-preferences.controller.js";
import { UserProfileController } from "./presentation/user-profile.controller.js";
import { UsersController } from "./presentation/users.controller.js";

@Module({
  imports: [AuditLogsModule, CashManagementModule],
  controllers: [
    UserProfileController,
    UserPreferencesController,
    UsersController,
    StaffInvitationsAuthController,
  ],
  providers: [
    PasswordHasherService,
    InMemoryInvitationDeliveryAdapter,
    { provide: INVITATION_DELIVERY_PORT, useExisting: InMemoryInvitationDeliveryAdapter },
    PrismaUsersRepository,
    { provide: USERS_REPOSITORY_PORT, useExisting: PrismaUsersRepository },
    UsersService,
  ],
  exports: [INVITATION_DELIVERY_PORT],
})
export class UsersModule {}
