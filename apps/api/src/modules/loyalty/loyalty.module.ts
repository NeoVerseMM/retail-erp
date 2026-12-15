import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { LoyaltyFacade } from "./application/loyalty.facade.js";
import { LoyaltyService } from "./application/loyalty.service.js";
import { LOYALTY_REPOSITORY_PORT } from "./domain/loyalty.repository.js";
import { PrismaLoyaltyRepository } from "./infrastructure/prisma-loyalty.repository.js";
import { LoyaltyController } from "./presentation/loyalty.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [LoyaltyController],
  providers: [
    {
      provide: LOYALTY_REPOSITORY_PORT,
      useClass: PrismaLoyaltyRepository,
    },
    LoyaltyService,
    LoyaltyFacade,
  ],
  exports: [LoyaltyFacade, LoyaltyService],
})
export class LoyaltyModule {}
