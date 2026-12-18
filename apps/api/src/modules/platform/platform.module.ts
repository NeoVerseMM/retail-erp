import { Module } from "@nestjs/common";
import { PasswordHasherService } from "../../common/infrastructure/security/password-hasher.service.js";
import { RolesModule } from "../roles/roles.module.js";
import { PlatformBillingService } from "./application/platform-billing.service.js";
import { PlatformService } from "./application/platform.service.js";
import { PLATFORM_BILLING_REPOSITORY_PORT } from "./domain/platform-billing.repository.js";
import { PLATFORM_REPOSITORY_PORT } from "./domain/platform.repository.js";
import { PrismaPlatformBillingRepository } from "./infrastructure/prisma-platform-billing.repository.js";
import { PrismaPlatformRepository } from "./infrastructure/prisma-platform.repository.js";
import { PlatformBillingController } from "./presentation/platform-billing.controller.js";
import { PlatformController } from "./presentation/platform.controller.js";
import { ScheduledBillingSweepController } from "./presentation/scheduled-billing-sweep.controller.js";

@Module({
  imports: [RolesModule],
  controllers: [PlatformController, PlatformBillingController, ScheduledBillingSweepController],
  providers: [
    PasswordHasherService,
    PrismaPlatformRepository,
    { provide: PLATFORM_REPOSITORY_PORT, useExisting: PrismaPlatformRepository },
    PlatformService,
    PrismaPlatformBillingRepository,
    { provide: PLATFORM_BILLING_REPOSITORY_PORT, useExisting: PrismaPlatformBillingRepository },
    PlatformBillingService,
  ],
})
export class PlatformModule {}
