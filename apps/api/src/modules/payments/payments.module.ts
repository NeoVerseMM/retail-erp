import { Module } from "@nestjs/common";
import { AccountingModule } from "../accounting/accounting.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { LoyaltyModule } from "../loyalty/loyalty.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { PaymentsFacade } from "./application/payments.facade.js";
import { PaymentsService } from "./application/payments.service.js";
import { PAYMENT_REPOSITORY_PORT } from "./domain/payment.repository.js";
import { PrismaPaymentRepository } from "./infrastructure/prisma-payment.repository.js";
import { PaymentsController } from "./presentation/payments.controller.js";

@Module({
  imports: [AuditLogsModule, LoyaltyModule, CashManagementModule, SettingsModule, AccountingModule],
  controllers: [PaymentsController],
  providers: [
    PrismaPaymentRepository,
    { provide: PAYMENT_REPOSITORY_PORT, useExisting: PrismaPaymentRepository },
    PaymentsService,
    PaymentsFacade,
  ],
  exports: [PaymentsFacade],
})
export class PaymentsModule {}
