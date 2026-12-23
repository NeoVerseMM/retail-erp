import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { AccountingFacade } from "./application/accounting.facade.js";
import { AccountingService } from "./application/accounting.service.js";
import { ACCOUNTING_REPOSITORY_PORT } from "./domain/accounting.repository.js";
import { PrismaAccountingRepository } from "./infrastructure/prisma-accounting.repository.js";
import { AccountingController } from "./presentation/accounting.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [AccountingController],
  providers: [
    AccountingService,
    AccountingFacade,
    {
      provide: ACCOUNTING_REPOSITORY_PORT,
      useClass: PrismaAccountingRepository,
    },
  ],
  exports: [AccountingFacade],
})
export class AccountingModule {}
